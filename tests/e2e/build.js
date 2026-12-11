
const esbuild = require("esbuild");
Promise.all(["draft", "lexical", "insta", "rerender"].map(function (n) {
  return esbuild.build({ entryPoints: ["src/" + n + "-page.js"], bundle: true, outfile: "dist/" + n + ".js", define: { "process.env.NODE_ENV": "\"production\"", global: "window" }, logLevel: "error" });
})).then(function () { console.log("built"); });

