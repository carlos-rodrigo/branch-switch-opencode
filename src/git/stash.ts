import type { PluginInput } from '@opencode-ai/plugin';

type Shell = PluginInput['$'];

const STASH_PREFIX = 'opencode-auto-stash';

function stashMessage(fromBranch: string, toBranch: string): string {
	return `${STASH_PREFIX}: ${fromBranch} -> ${toBranch}`;
}

export async function autoStash($: Shell, cwd: string, fromBranch: string, toBranch: string): Promise<boolean> {
	const msg = stashMessage(fromBranch, toBranch);
	try {
		await $`git -C ${cwd} stash push --include-untracked -m ${msg}`.text();
		return true;
	} catch {
		return false;
	}
}

export async function findAutoStash($: Shell, cwd: string, targetBranch: string): Promise<string | null> {
	try {
		const result = await $`git -C ${cwd} stash list`.text();
		const lines = result.trim().split('\n');

		for (const line of lines) {
			const searchPattern = `${STASH_PREFIX}: ${targetBranch} ->`;
			if (line.includes(searchPattern)) {
				const match = line.match(/^(stash@\{(\d+)\})/);
				if (match) return match[1];
			}
		}

		const reversePattern = `-> ${targetBranch}`;
		for (const line of lines) {
			if (line.includes(STASH_PREFIX) && line.includes(reversePattern)) {
				const match = line.match(/^(stash@\{(\d+)\})/);
				if (match) return match[1];
			}
		}

		return null;
	} catch {
		return null;
	}
}

export async function autoRestore(
	$: Shell,
	cwd: string,
	branch: string
): Promise<{ restored: boolean; conflict: boolean; stashRef?: string }> {
	const stashRef = await findAutoStash($, cwd, branch);
	if (!stashRef) return { restored: false, conflict: false };

	try {
		await $`git -C ${cwd} stash pop --index ${stashRef}`.text();
		return { restored: true, conflict: false, stashRef };
	} catch {
		return { restored: false, conflict: true, stashRef };
	}
}
