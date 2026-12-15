import { checkIssue } from '../incident/run';
import { repo } from '../storage/repo';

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
  if (await repo.getVerdict(issueId)) return; // already handled (events can be delivered twice)
  await checkIssue(issueId, 'always');
}
