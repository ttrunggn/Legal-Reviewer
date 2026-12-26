import { buildExample } from "@server/example";
import { Home } from "./home";

export default async function Page() {
  return <Home example={await buildExample()} />;
}
