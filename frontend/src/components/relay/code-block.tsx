/** Read-only JSON for operator views. Values are recorded tool inputs, rendered as text. */
export function CodeBlock({ value, label }: { value: unknown; label?: string }) {
  return (
    <pre
      aria-label={label}
      className="max-h-56 overflow-auto rounded-lg bg-secondary p-3 font-mono text-xs leading-5 text-secondary ring-1 ring-secondary ring-inset"
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}
