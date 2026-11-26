import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FabricLogin } from "./FabricLogin";

// Hermetic fetch stub: records every call so the test can assert no login request was sent.
function stubFetch() {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    urls.push(url);
    return { ok: true, json: async () => ({ access_token: "h.e30.s" }) } as Response;
  }));
  return urls;
}

describe("FabricLogin", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("starts empty and refuses empty sign-in", async () => {
    const urls = stubFetch();
    const onSignedIn = vi.fn();
    render(<FabricLogin onSignedIn={onSignedIn} />);
    const user = screen.getByLabelText("username") as HTMLInputElement;
    const pass = screen.getByLabelText("password") as HTMLInputElement;
    const signIn = screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement;
    expect(user.value).toBe("");
    expect(pass.value).toBe("");
    expect(signIn.disabled).toBe(true);

    fireEvent.change(pass, { target: { value: "s3cret" } });
    expect(signIn.disabled).toBe(true);
    // Enter in a field submits the form; the empty username must still send nothing.
    fireEvent.submit(signIn.closest("form")!);
    await new Promise((r) => setTimeout(r, 0));
    expect(urls.filter((u) => u.includes("/api/auth/login"))).toHaveLength(0);
    expect(onSignedIn).not.toHaveBeenCalled();

    fireEvent.change(user, { target: { value: "alice" } });
    expect(signIn.disabled).toBe(false);
  });
});
