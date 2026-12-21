/** Information légale que joe doit compléter avant la mise en ligne (bien visible exprès). */
export function Todo({ children }: { children: React.ReactNode }) {
  return <mark className="todo">[À compléter : {children}]</mark>;
}
