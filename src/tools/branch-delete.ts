import type { PluginInput } from '@opencode-ai/plugin';
import { tool } from '@opencode-ai/plugin';

type Shell = PluginInput['$'];

import { branchExists, currentBranch, defaultBranch, isMergedInto } from '../git/queries';
import { isWorktreeCheckedOut } from '../git/safety';

export function createBranchDeleteTool($: Shell, cwd: string) {
	return tool({
		description:
			'Delete a git branch with safety guards. Checks that the branch is not the current branch, not checked out in another worktree, and whether it has been merged. Use force=true to delete unmerged branches.',
		args: {
			branch: tool.schema.string().describe('Branch name to delete'),
			force: tool.schema
				.boolean()
				.optional()
				.describe('Force delete even if not merged (default: false). Uses git branch -D instead of -d.')
		},
		async execute(args) {
			try {
				const targetBranch = args.branch.trim();
				const forceDelete = args.force ?? false;

				const exists = await branchExists($, cwd, targetBranch);
				if (!exists) {
					return `Branch "${targetBranch}" does not exist.`;
				}

				const current = await currentBranch($, cwd);
				if (targetBranch === current) {
					return `Cannot delete "${targetBranch}" because it is the current branch. Switch to another branch first.`;
				}

				const worktreePath = await isWorktreeCheckedOut($, cwd, targetBranch);
				if (worktreePath) {
					return `Cannot delete "${targetBranch}" because it is checked out in worktree at: ${worktreePath}`;
				}

				const mainBranch = await defaultBranch($, cwd);
				const merged = await isMergedInto($, cwd, targetBranch, mainBranch);

				if (!merged && !forceDelete) {
					return `Branch "${targetBranch}" has NOT been merged into "${mainBranch}". Use force=true to delete it anyway, or merge it first.`;
				}

				const flag = forceDelete ? '-D' : '-d';

				try {
					const result = await $`git -C ${cwd} branch ${flag} ${targetBranch}`.text();
					const status = merged ? '(was merged)' : '(force deleted, was NOT merged)';
					return `Deleted branch "${targetBranch}" ${status}. ${result.trim()}`;
				} catch (deleteError) {
					const msg = deleteError instanceof Error ? deleteError.message : String(deleteError);
					return `Failed to delete "${targetBranch}": ${msg}`;
				}
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				return `Failed to delete branch: ${message}`;
			}
		}
	});
}
