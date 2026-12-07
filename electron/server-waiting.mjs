import { setTimeout as delay } from "node:timers/promises";

const SERVER_WAIT_MS = 120_000;
const SERVER_RETRY_MS = 3_000;

/** At login macOS can open this app before Wi-Fi and Tailscale are up: wait for the server by itself, and ask only
 * once it has stayed silent for a while. Disconnecting erases the sign-in, so it always goes through the warning. */
export function serverWaiter({ isShown, answers, navigate, waitingPage, ask, disconnect, now = Date.now, sleep = delay }) {
  let waitingFor = null;
  return async function serverUnreachable(server, description) {
    if (waitingFor === server.origin) return;
    waitingFor = server.origin;
    try {
      void navigate(waitingPage(server.name));
      for (;;) {
        const since = now();
        while (now() - since < SERVER_WAIT_MS) {
          if (!isShown(server.origin)) return;
          if (await answers(server.origin)) {
            void navigate(server.origin);
            return;
          }
          await sleep(SERVER_RETRY_MS);
        }
        if (!isShown(server.origin)) return;
        const { response } = await ask({
          type: "warning",
          buttons: ["Keep waiting", "Disconnect…"],
          defaultId: 0,
          cancelId: 0,
          message: `${server.name} isn't answering`,
          detail: `${description}. Openpals keeps trying by itself. Check that this computer is online and that the server is running.`,
        });
        if (response === 1) await disconnect();
      }
    } finally {
      waitingFor = null;
    }
  };
}
