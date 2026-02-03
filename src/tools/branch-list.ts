import type { PluginInput } from '@opencode-ai/plugin';
import { tool } from '@opencode-ai/plugin';

type Shell = PluginInput['$'];

import { type BranchInfo, currentBranch, listBranches, recentBranches } from '../git/queries';

interface BranchGroup {
	current: BranchInfo | null;
	recent: BranchInfo[];
	local: BranchInfo[];
	remote: BranchInfo[];
}

function groupBranches(branches: BranchInfo[], recentNames: string[]): BranchGroup {
	const recentSet = new Set(recentNames);
	const result: BranchGroup = {
		current: null,
		recent: [],
		local: [],
		remote: []
	};

	for (const branch of branches) {
		if (branch.isCurrent) {
			result.current = branch;
		} else if (branch.isRemoteOnly) {
			result.remote.push(branch);
		} else if (recentSet.has(branch.name)) {
			result.recent.push(branch);
		} else {
			result.local.push(branch);
		}
	}

	result.recent.sort((a, b) => recentNames.indexOf(a.name) - recentNames.indexOf(b.name));

	return result;
}

function formatBranch(b: BranchInfo): string {
	const parts = [b.name];
	if (b.date) parts.push(`(${b.date})`);
	if (b.trackingStatus) parts.push(`[${b.trackingStatus}]`);
	if (b.subject) parts.push(b.subject);
	return parts.join('  ');
}

function formatGroup(group: BranchGroup): string {
	const sections: string[] = [];

	if (group.current) {
		sections.push(`CURRENT:\n  * ${formatBranch(group.current)}`);
	}

	if (group.recent.length > 0) {
		const lines = group.recent.map((b) => `    ${formatBranch(b)}`).join('\n');
		sections.push(`RECENT:\n${lines}`);
	}

	if (group.local.length > 0) {
		const lines = group.local.map((b) => `    ${formatBranch(b)}`).join('\n');
		sections.push(`LOCAL:\n${lines}`);
	}

	if (group.remote.length > 0) {
		const lines = group.remote.map((b) => `    ${formatBranch(b)} [remote]`).join('\n');
		sections.push(`REMOTE:\n${lines}`);
	}

	return sections.join('\n\n');
}

export function createBranchListTool($: Shell, cwd: string) {
	return tool({
		description:
			'List git branches sorted by recent activity with metadata. Returns branches grouped by current, recently visited, local, and remote. Use this to show the user available branches or to populate a branch picker.',
		args: {
			includeRemote: tool.schema.boolean().optional().describe('Include remote-only branches (default: false)'),
			limit: tool.schema.number().optional().describe('Maximum number of branches to return (default: all)')
		},
		async execute(args) {
			try {
				const includeRemote = args.includeRemote ?? false;
				const branches = await listBranches($, cwd, includeRemote);
				const recent = await recentBranches($, cwd);
				const current = await currentBranch($, cwd);

				const group = groupBranches(branches, recent);

				let allBranches = [...(group.current ? [group.current] : []), ...group.recent, ...group.local, ...group.remote];

				if (args.limit && args.limit > 0) {
					allBranches = allBranches.slice(0, args.limit);
				}

				const formatted = formatGroup(group);
				const summary = `Currently on: ${current} | ${branches.length} branches total`;

				return `${summary}\n\n${formatted}`;
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				return `Failed to list branches: ${message}`;
			}
		}
	});
}
