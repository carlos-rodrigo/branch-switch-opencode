import type { PluginInput } from '@opencode-ai/plugin';

type Shell = PluginInput['$'];

export interface BranchInfo {
	name: string;
	shortHash: string;
	date: string;
	upstream: string;
	trackingStatus: string;
	subject: string;
	isCurrent: boolean;
	isRemoteOnly: boolean;
}

export interface AheadBehind {
	ahead: number;
	behind: number;
}

const FIELD_SEP = '\x1f';

export async function currentBranch($: Shell, cwd: string): Promise<string> {
	const result = await $`git -C ${cwd} rev-parse --abbrev-ref HEAD`.text();
	return result.trim();
}

export async function listBranches($: Shell, cwd: string, includeRemote: boolean): Promise<BranchInfo[]> {
	const current = await currentBranch($, cwd);

	const format = [
		'%(refname:short)',
		'%(objectname:short)',
		'%(committerdate:relative)',
		'%(upstream:short)',
		'%(upstream:track)',
		'%(subject)'
	].join(FIELD_SEP);

	const localResult = await $`git -C ${cwd} for-each-ref --sort=-committerdate --format=${format} refs/heads/`.text();
	const branches = parseBranchLines(localResult, current, false);

	if (!includeRemote) return branches;

	const remoteResult =
		await $`git -C ${cwd} for-each-ref --sort=-committerdate --format=${format} refs/remotes/ --no-merged=HEAD`.text();
	const remoteBranches = parseBranchLines(remoteResult, current, true).filter((rb) => {
		const localName = rb.name.replace(/^[^/]+\//, '');
		return !branches.some((lb) => lb.name === localName) && !rb.name.endsWith('/HEAD');
	});

	return [...branches, ...remoteBranches];
}

function parseBranchLines(output: string, currentBranchName: string, isRemote: boolean): BranchInfo[] {
	return output
		.trim()
		.split('\n')
		.filter((line) => line.length > 0)
		.map((line) => {
			const [name, shortHash, date, upstream, trackingStatus, subject] = line.split(FIELD_SEP);
			return {
				name: name ?? '',
				shortHash: shortHash ?? '',
				date: date ?? '',
				upstream: upstream ?? '',
				trackingStatus: (trackingStatus ?? '').replace(/[[\]]/g, ''),
				subject: subject ?? '',
				isCurrent: name === currentBranchName,
				isRemoteOnly: isRemote
			};
		});
}

export async function recentBranches($: Shell, cwd: string, limit: number = 10): Promise<string[]> {
	const result = await $`git -C ${cwd} log --walk-reflogs --format=%gs HEAD`.text();

	const seen = new Set<string>();
	const recent: string[] = [];
	const current = await currentBranch($, cwd);

	for (const line of result.split('\n')) {
		const match = line.match(/(?:checkout|switch):\s+moving from .+ to (.+)/);
		if (!match) continue;

		const branch = match[1].trim();
		if (branch === current || seen.has(branch)) continue;

		seen.add(branch);
		recent.push(branch);
		if (recent.length >= limit) break;
	}

	return recent;
}

export async function aheadBehind($: Shell, cwd: string, branch: string, upstream: string): Promise<AheadBehind> {
	try {
		const result = await $`git -C ${cwd} rev-list --left-right --count ${branch}...${upstream}`.text();
		const [ahead, behind] = result.trim().split(/\s+/).map(Number);
		return { ahead: ahead ?? 0, behind: behind ?? 0 };
	} catch {
		return { ahead: 0, behind: 0 };
	}
}

export async function branchExists($: Shell, cwd: string, branch: string): Promise<boolean> {
	try {
		await $`git -C ${cwd} rev-parse --verify refs/heads/${branch}`.quiet();
		return true;
	} catch {
		return false;
	}
}

export async function remoteBranchExists($: Shell, cwd: string, branch: string): Promise<boolean> {
	try {
		const result = await $`git -C ${cwd} for-each-ref --format=%(refname:short) refs/remotes/`.text();
		return result
			.trim()
			.split('\n')
			.some((ref: string) => ref.replace(/^[^/]+\//, '') === branch);
	} catch {
		return false;
	}
}

export async function defaultBranch($: Shell, cwd: string): Promise<string> {
	try {
		const result = await $`git -C ${cwd} symbolic-ref refs/remotes/origin/HEAD`.text();
		return result.trim().replace('refs/remotes/origin/', '');
	} catch {
		return 'main';
	}
}

export async function isMergedInto($: Shell, cwd: string, branch: string, target: string): Promise<boolean> {
	try {
		const result = await $`git -C ${cwd} branch --merged ${target} --format=%(refname:short)`.text();
		return result
			.trim()
			.split('\n')
			.some((b: string) => b.trim() === branch);
	} catch {
		return false;
	}
}
