export function restCommand(origin: string, path: string, method: "GET" | "POST") {
  const url = origin + path.replace(/\/:(\w+)/g, "/<$1>");
  const flags = method === "POST" ? "-X POST -H 'Content-Type: application/json' --data '{}' " : "";
  return `curl -s ${flags}'${url}'`;
}
