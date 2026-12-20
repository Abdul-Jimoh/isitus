/**
 * The request body for a comment only the team can see. Jira Service Management shows a comment to
 * the customer who raised the request unless it carries this property; other Jira projects ignore it.
 */
export function internalComment(body: unknown) {
  return { body, properties: [{ key: 'sd.public.comment', value: { internal: true } }] };
}
