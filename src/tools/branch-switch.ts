import type { PluginInput } from '@opencode-ai/plugin';
import { tool } from '@opencode-ai/plugin';
import { branchExists, currentBranch, remoteBranchExists } from '../git/queries';
import { checkSafeToSwitch, dirtyFileCount, isDetachedHead, isDirty } from '../git/safety';
import { autoRestore, autoStash } from '../git/stash';

type Shell = PluginInput['$'];
type PluginClient = PluginInput['client'];

export function createBranchSwitchTool($: Shell, client: PluginClient, cwd: string) {
	return tool({
		description:
			'Switch to a git branch with safety checks and auto-stash. Detects dirty state, in-progress operations (rebase/merge/cherry-pick), and worktree conflicts. Auto-stashes uncommitted changes before switching and can restore them when returning to a branch. Fetches from remote before switching to handle remote-only branches.',
		args: {
			branch: tool.schema.string().describe('Branch name to switch to'),
			autoStashEnabled: tool.schema
				.boolean()
				.optional()
				.describe('Auto-stash uncommitted changes before switching (default: true)')
		},
		async execute(args) {
			try {
				const targetBranch = args.branch.trim();
				const shouldAutoStash = args.autoStashEnabled ?? true;
				const current = await currentBranch($, cwd);

				if (targetBranch === current) {
					return `Already on branch "${targetBranch}".`;
				}

				const detached = await isDetachedHead($, cwd);
				const fromLabel = detached ? 'detached HEAD' : current;

				const safety = await checkSafeToSwitch($, cwd, targetBranch);
				if (!safety.safe) {
					return `Cannot switch branches: ${safety.reason}`;
				}

				const dirty = await isDirty($, cwd);
				let stashed = false;

				if (dirty && shouldAutoStash) {
					const fileCount = await dirtyFileCount($, cwd);
					stashed = await autoStash($, cwd, fromLabel, targetBranch);
					if (!stashed) {
						return `Failed to auto-stash ${fileCount} uncommitted changes. Stash or commit manually before switching.`;
					}
				} else if (dirty && !shouldAutoStash) {
					return `Working tree has uncommitted changes. Commit, stash, or enable auto-stash before switching.`;
				}

				const localExists = await branchExists($, cwd, targetBranch);

				if (!localExists) {
					await $`git -C ${cwd} fetch --prune`.quiet();

					const remoteExists = await remoteBranchExists($, cwd, targetBranch);
					if (!remoteExists) {
						if (stashed) {
							await $`git -C ${cwd} stash pop`.quiet();
						}
						return `Branch "${targetBranch}" does not exist locally or on any remote.`;
					}
				}

				try {
					await $`git -C ${cwd} switch ${targetBranch}`.text();
				} catch {
					try {
						await $`git -C ${cwd} checkout ${targetBranch}`.text();
					} catch (checkoutError) {
						if (stashed) {
							await $`git -C ${cwd} stash pop`.quiet();
						}
						const msg = checkoutError instanceof Error ? checkoutError.message : String(checkoutError);
						return `Failed to switch to "${targetBranch}": ${msg}`;
					}
				}

				const messages: string[] = [`Switched from "${fromLabel}" to "${targetBranch}".`];

				if (stashed) {
					messages.push(`Auto-stashed uncommitted changes from "${fromLabel}".`);
				}

				const restore = await autoRestore($, cwd, targetBranch);
				if (restore.restored) {
					messages.push(`Restored previously stashed changes for "${targetBranch}".`);
				} else if (restore.conflict) {
					messages.push(
						`Found stashed changes for "${targetBranch}" but restoring caused conflicts. Resolve manually with: git stash pop (stash ref: ${restore.stashRef})`
					);
				}

				const toastMessage = stashed
					? `Switched to ${targetBranch} (auto-stashed changes)`
					: `Switched to ${targetBranch}`;

				await client.tui
					.showToast({
						body: {
							title: 'Branch Switched',
							message: toastMessage,
							variant: 'success'
						}
					})
					.catch(() => {});

				return messages.join(' ');
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				return `Failed to switch branches: ${message}`;
			}
		}
	});
}
