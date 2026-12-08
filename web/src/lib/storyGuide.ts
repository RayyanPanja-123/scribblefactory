// Prompts for a chat AI. The library list and the story guide are built by the API (api/ai_routes.py: one source, shared with the MCP server).
export async function libraryRecords(standalone = false): Promise<string> {
  try {
    const r = await fetch(`/api/ai/library-list?standalone=${standalone}`)
    return r.ok ? await r.text() : ''
  } catch {
    return '' // the API is down: the prompt says "unavailable: use built-ins only"
  }
}

type Issue = { section?: string; line?: number | null; message: string }
/** a prompt asking the chat AI to fix the checker's issues. body: a part's story.md (answer = that script only);
 * none: a Story Package still open in the chat (answer = the whole package again) */
export function fixPrompt(issues: Issue[], body?: string): string {
  const list = issues.map((i) => `- ${[i.section, i.line ? `line ${i.line}` : ''].filter(Boolean).join(', ') || 'whole script'}: ${i.message}`)
  return body
    ? ['The scribblefactory checker found these issues in this part script. Fix every problem, and every warning that fits the story. Follow the story guide. Reply with only the whole corrected script in one fenced `md` block.',
      '', ...list, '', '```md', body.trimEnd(), '```', ''].join('\n')
    : ['The scribblefactory checker found these issues in your Story Package (line numbers are in the package as pasted). Fix every error, and every warning that fits the story. Reply with only the whole corrected Story Package: same markers, one `text` block, never a partial one.',
      '', ...list, ''].join('\n')
}
