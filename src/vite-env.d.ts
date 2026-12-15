/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module '../dist/server.cjs' {
  const app: any;
  export { app };
}

declare module '*/dist/server.cjs' {
  const app: any;
  export { app };
}
