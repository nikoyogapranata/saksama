import type { CaseView } from "@/lib/case-view";

export type ApiAnswer<View = CaseView> =
  | { ok: true; view: View }
  | { ok: false; error: string; message: string };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** "busy" means another tab, or a request from before a refresh, is still working. */
export async function sendPatiently<View = CaseView>(path: string, body: object) {
  let answer = await send<View>(path, body);
  for (let i = 0; i < 60 && !answer.ok && answer.error === "busy"; i++) {
    await wait(3000);
    answer = await send<View>(path, body);
  }
  return answer;
}

/** Talks to our own API. A JSON body or a form is sent as POST, nothing as GET. */
export async function send<View = CaseView>(
  path: string,
  body?: object | FormData,
  method = body ? "POST" : "GET",
): Promise<ApiAnswer<View>> {
  try {
    const isForm = body instanceof FormData;
    const response = await fetch(path, {
      method,
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: isForm ? body : body && JSON.stringify(body),
    });
    const data = await response.json();
    return response.ok
      ? { ok: true, view: data }
      : { ok: false, error: data.error, message: data.message };
  } catch {
    return { ok: false, error: "network", message: "Koneksi terputus. Coba lagi." };
  }
}
