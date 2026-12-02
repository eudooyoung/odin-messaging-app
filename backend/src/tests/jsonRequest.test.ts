import { createApp } from "@/app";
import { env } from "@/config/env.config";
import request from "supertest";
import { it } from "vitest";

const jsonBodyLimit = 100 * 1024;
const jsonBodyWithSize = (size: number) =>
  JSON.stringify({ padding: "x".repeat(size - Buffer.byteLength('{"padding":""}')) });

it.each([
  { method: "put", path: "/users/me/profile-image" },
  { method: "post", path: "/auth/register" },
] as const)("returns 400 for malformed JSON sent to $path", async ({ method, path }) => {
  const submission = request(createApp())[method](path);
  await submission
    .set("Origin", env.frontendOrigin)
    .type("json")
    .send('{"incomplete":')
    .expect(400, { error: { message: "Invalid JSON payload" } })
    .expect("Access-Control-Allow-Origin", env.frontendOrigin);
});

it("returns 413 with CORS headers when JSON exceeds the parser limit by one byte", async () => {
  await request(createApp())
    .put("/users/me/profile-image")
    .set("Origin", env.frontendOrigin)
    .type("json")
    .send(jsonBodyWithSize(jsonBodyLimit + 1))
    .expect(413, { error: { message: "Payload Too Large" } })
    .expect("Access-Control-Allow-Origin", env.frontendOrigin)
    .expect("Access-Control-Allow-Credentials", "true");
});

it("accepts JSON at the current limit and passes it to authentication", async () => {
  await request(createApp())
    .put("/users/me/profile-image")
    .set("Origin", env.frontendOrigin)
    .type("json")
    .send(jsonBodyWithSize(jsonBodyLimit))
    .expect(401)
    .expect("Access-Control-Allow-Origin", env.frontendOrigin);
});
