import { apiClient } from "./apiClient";

const refuse = (status: number, type: string, body: string) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    headers: { get: () => type },
    text: async () => body,
  }) as any;
};

beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

it("shows the words the server sends as plain text", async () => {
  refuse(401, "text/plain;charset=UTF-8", "This account is disabled.");
  await expect(apiClient.post("/users/login", {})).rejects.toThrow("This account is disabled.");
});

it("shows the message inside a JSON refusal", async () => {
  refuse(409, "application/json", JSON.stringify({ message: "A record with that value already exists." }));
  await expect(apiClient.post("/x", {})).rejects.toThrow("already exists");
});

it("never shows a bare status code", async () => {
  refuse(502, "text/html", "<html></html>");
  await expect(apiClient.get("/x")).rejects.toThrow("Something went wrong. Please try again.");
});
