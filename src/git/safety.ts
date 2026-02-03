import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PluginInput } from '@opencode-ai/plugin';

type Shell = PluginInput['$'];

export interface SafetyStatus {
	safe: boolean;
	reason?: string;
}

export async function isDirty($: Shell, cwd: string): Promise<boolean> {
	const result = await $`git -C ${cwd} status --porcelain`.text();
	return result.trim().length > 0;
}

export async function dirtyFileCount($: Shell, cwd: string): Promise<number> {
	const result = await $`git -C ${cwd} status --porcelain`.text();
	return result
		.trim()
		.split('\n')
		.filter((l: string) => l.length > 0).length;
}

function gitDir(cwd: string): string {
	return join(cwd, '.git');
}

export function isRebaseInProgress(cwd: string): boolean {
	return existsSync(join(gitDir(cwd), 'rebase-merge')) || existsSync(join(gitDir(cwd), 'rebase-apply'));
}

export function isMergeInProgress(cwd: string): boolean {
	return existsSync(join(gitDir(cwd), 'MERGE_HEAD'));
}

export function isCherryPickInProgress(cwd: string): boolean {
	return existsSync(join(gitDir(cwd), 'CHERRY_PICK_HEAD'));
}

export async function isDetachedHead($: Shell, cwd: string): Promise<boolean> {
	try {
		await $`git -C ${cwd} symbolic-ref HEAD`.quiet();
		return false;
	} catch {
		return true;
	}
}

export async function isWorktreeCheckedOut($: Shell, cwd: string, branch: string): Promise<string | null> {
	try {
		const result =
			await $`git -C ${cwd} for-each-ref --format=${'%(refname:short) %(worktreepath)'} refs/heads/${branch}`.text();
		const line = result.trim();
		if (!line) return null;

		const parts = line.split(' ');
		const worktreePath = parts.slice(1).join(' ').trim();
		return worktreePath.length > 0 ? worktreePath : null;
	} catch {
		return null;
	}
}

export async function checkSafeToSwitch($: Shell, cwd: string, targetBranch: string): Promise<SafetyStatus> {
	if (isRebaseInProgress(cwd)) {
		return {
			safe: false,
			reason:
				'A rebase is in progress. Finish or abort it before switching branches: git rebase --continue or git rebase --abort'
		};
	}

	if (isMergeInProgress(cwd)) {
		return {
			safe: false,
			reason:
				'A merge is in progress. Finish or abort it before switching branches: git merge --continue or git merge --abort'
		};
	}

	if (isCherryPickInProgress(cwd)) {
		return {
			safe: false,
			reason:
				'A cherry-pick is in progress. Finish or abort it before switching branches: git cherry-pick --continue or git cherry-pick --abort'
		};
	}

	const worktreePath = await isWorktreeCheckedOut($, cwd, targetBranch);
	if (worktreePath) {
		return {
			safe: false,
			reason: `Branch "${targetBranch}" is already checked out in worktree at: ${worktreePath}`
		};
	}

	return { safe: true };
}
