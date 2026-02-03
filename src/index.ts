import type { Plugin } from '@opencode-ai/plugin';
import { createBranchDeleteTool } from './tools/branch-delete';
import { createBranchListTool } from './tools/branch-list';
import { createBranchSwitchTool } from './tools/branch-switch';

export const BranchSwitcherPlugin: Plugin = async ({ $, client, worktree }) => {
	const cwd = worktree;

	return {
		tool: {
			branch_list: createBranchListTool($, cwd),
			branch_switch: createBranchSwitchTool($, client, cwd),
			branch_delete: createBranchDeleteTool($, cwd)
		},

		async config(config) {
			config.command = config.command ?? {};

			config.command['branch'] = {
				template: [
					'If $ARGUMENTS is provided, use branch_switch to switch to that branch with auto-stash enabled.',
					'If $ARGUMENTS is empty, first use branch_list to get all branches,',
					'then use the question tool to present them as selectable options for the user.',
					'Group the options: put recent branches first (labeled with their relative date),',
					'then remaining local branches sorted by date.',
					'Each option label should be the branch name.',
					'Each option description should show: relative date and last commit subject.',
					'After the user picks a branch, call branch_switch with their selection.'
				].join(' '),
				description: 'Switch git branch (e.g. /branch main)'
			};

			config.command['branches'] = {
				template: [
					'Use branch_list with includeRemote=true to show all branches with full metadata.',
					'Format the output as a readable grouped list:',
					'current branch first, then recently visited, then local, then remote-only branches.',
					'Include relative date, ahead/behind status, and last commit subject for each.'
				].join(' '),
				description: 'List all git branches with metadata'
			};

			config.command['branch-delete'] = {
				template: [
					'If $ARGUMENTS is provided, use branch_delete to delete that branch.',
					'If the branch is not merged, warn the user and ask for confirmation before using force=true.',
					'If $ARGUMENTS is empty, use branch_list to show branches,',
					'then ask the user which branch to delete using the question tool.'
				].join(' '),
				description: 'Delete a git branch (e.g. /branch-delete feature-old)'
			};
		}
	};
};
