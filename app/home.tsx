// The first page: what the app is for, one mistake from a sample contract, and the contracts in the app.
import Link from "next/link";
import type { Example } from "@server/example";
import { Places } from "./components/places";
import { Contracts } from "./contracts";

export function Home({ example }: { example: Example }) {
  return (
    <>
      <div className="intro">
        <div>
          <h1>Find the mistakes in a fund&apos;s contract before you build its online form</h1>
          <p className="lead">
            Add the contract the fund sent you. You get what doesn&apos;t match or is missing, marked in the text, and a question to the
            fund for each.
          </p>
          <div className="row">
            <Link className="btn primary big" href="/new">
              Add a contract
            </Link>
            <Link className="btn" href="/example">
              See an example, step by step
            </Link>
          </div>
        </div>
        <section className="panel">
          <h2>What is the least an investor can put in?</h2>
          <p>This contract gives two answers. Only the fund can say which one is right.</p>
          <Places places={example.places} short />
        </section>
      </div>
      <Contracts />
    </>
  );
}
