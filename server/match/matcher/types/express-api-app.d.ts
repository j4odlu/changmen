/** Narrow existing Express API consumed by the matcher factory; adds no runtime dependency. */
declare module "express" {
  const express: {
    (): import("./matcher-api-app.ts").MatcherApiApplication;
    json(): import("./matcher-api-app.ts").MatcherRequestHandler;
    static(root: string): import("./matcher-api-app.ts").MatcherRequestHandler;
  };
  export default express;
}
