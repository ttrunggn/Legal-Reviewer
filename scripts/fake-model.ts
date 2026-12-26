// Runs the stand-in for the AI providers (tests/fake-model.ts) as a server of its own, so the app can be
// clicked through with a "live" model that needs no key and costs nothing:
//   npx tsx --tsconfig tsconfig.json scripts/fake-model.ts 3199
//   OPENAI_API_KEY=none OPENAI_BASE_URL=http://127.0.0.1:3199/v1 npm start -- -p 3125
import { startFakeModel } from "../tests/fake-model";

startFakeModel(Number(process.argv[2] ?? 3199)).then((m) => console.log(`Stand-in AI server on ${m.url}`));
