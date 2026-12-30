/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module '../build/server.cjs' {
  const app: any;
  export { app };
}

declare module '*/build/server.cjs' {
  const app: any;
  export { app };
}
