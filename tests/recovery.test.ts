import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { recovery } from "../lib/recovery";
test("portable server keeps custom paths, rejects other hosts and blocked codes", () => {
  const domain = "qr.shop.example.com";
  const source = {
    origin: "https://" + domain,
    id: "123456789012",
    target: "https://example.org/menu?date=1&item=2",
    color: "#151515",
    logo: "",
    created: 1,
    unsafe: 0,
    hits: 123,
  };
  const file = recovery(domain, [
    source,
    { ...source, id: "2", unsafe: 1 },
    { ...source, id: "3", origin: "https://go.example.com" },
  ]);
  let server: Function = () => {};
  runInNewContext(file.replace('import {createServer} from "node:http";', ""), {
    process: { env: {} },
    createServer: (fn: Function) => {
      server = fn;
      return { listen: () => {} };
    },
  });
  function request(id: string, host = domain) {
    let response;
    server(
      { headers: { host }, method: "GET", url: "/r/" + id + "?foo" },
      {
        setHeader: () => {},
        writeHead: (status: number, headers?: { Location: string }) =>
          (response = [status, headers?.Location]),
        end: () => {},
      },
    );
    return response;
  }
  assert.deepEqual(request(source.id), [302, source.target]);
  for (const id of ["2", "3", "unknown"])
    assert.deepEqual(request(id), [404, undefined]);
  assert.deepEqual(request(source.id, "qr.other.com"), [404, undefined]);
});
