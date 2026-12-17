import { checkIssue } from '../incident/run';

interface IssueEvent {
  issue?: { id?: string };
}

/**
 * Runs when a Jira work item is created. For JSM incidents it checks the watched vendors and
 * posts the verdict as a comment from the app. Anything that is not an incident is ignored.
 */
export async function onIssueCreated(event: IssueEvent) {
  const issueId = event.issue?.id;
  if (!issueId) return;
  await checkIssue(issueId, 'first'); // claims the work item first, so a repeated event posts nothing
}
