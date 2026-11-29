import { createCompilerServer } from "./compiler-http.js";

const token = process.env["API_TOKEN"];
if (!token) throw new Error("API_TOKEN is required");
createCompilerServer(token).listen(8081);
