// @types/react-dom n'est pas installé : le seul rendu utilisé par les tests.
declare module "react-dom/server" {
  export function renderToStaticMarkup(node: import("react").ReactNode): string;
}
