import { buildExample } from "@server/example";
import { Walk } from "./walk";

export default async function Page() {
  return <Walk example={await buildExample()} />;
}
