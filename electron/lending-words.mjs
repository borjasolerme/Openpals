// What lending asks the person in main's own dialogs, in the app's language. The page never supplies these words: it
// could otherwise describe a wider permission as a smaller one.

const place = (device, mac, other) => (device === "Mac" ? mac : other);
const thisDevice = { en: (device) => `this ${device}`, es: (device) => `este ${device === "computer" ? "ordenador" : device}` };

const EN = {
  cancel: "Cancel",
  lend: (device) => ({
    yes: `Let my bots use ${thisDevice.en(device)}`,
    title: (server) => `Let bots on ${server} use ${thisDevice.en(device)}?`,
    detail: [
      `Bots on this server can then see and use ${thisDevice.en(device)}'s screen and apps, including the browsers you are signed in to, while Openpals is open here.`,
      "Folders and running commands stay off until you turn them on.",
      `While it is lent, Openpals shows an icon in the ${place(device, "menu bar", "taskbar")}: pause or stop it there at any time.`,
    ].join("\n\n"),
  }),
  terminal: (device) => ({
    yes: "Let them run commands",
    title: `Let bots on your server run commands on ${thisDevice.en(device)}?`,
    detail: `Bots on your server could run any command on ${thisDevice.en(device)} as you, including reading and changing any file you can. Openpals asks you before the first command of each request unless a bot has full access. You can turn this off from the Openpals icon's menu.`,
  }),
  folder: (device) => `Choose a folder your bots may use on ${thisDevice.en(device)}`,
  home: {
    yes: "Share home folder",
    title: "Share your whole home folder?",
    detail: "Everything in your home folder becomes readable by the bots you allow. The places that hold keys, passwords and browser data, like .ssh and your browsers' profiles, always stay private.",
  },
};

const ES = {
  cancel: "Cancelar",
  lend: (device) => ({
    yes: "Permitir",
    title: (server) => `¿Dejar que los bots de ${server} usen ${thisDevice.es(device)}?`,
    detail: [
      "Podrán ver la pantalla y usar las apps, también los navegadores con tu sesión iniciada, mientras Openpals esté abierto aquí.",
      "Las carpetas y los comandos siguen apagados hasta que los actives.",
      `Mientras lo usen verás un icono de Openpals en la ${place(device, "barra de menús", "barra de tareas")}: desde ahí lo pausas o lo paras.`,
    ].join("\n\n"),
  }),
  terminal: (device) => ({
    yes: "Permitir comandos",
    title: `¿Dejar que los bots de tu servidor ejecuten comandos en ${thisDevice.es(device)}?`,
    detail: `Podrían ejecutar cualquier comando en ${thisDevice.es(device)} en tu nombre, también leer y cambiar cualquier archivo al que tú tengas acceso. Openpals te pregunta antes del primer comando de cada petición, salvo que el bot tenga acceso total. Puedes apagarlo desde el menú del icono de Openpals.`,
  }),
  folder: (device) => `Elige una carpeta o un disco que tus bots puedan usar en ${thisDevice.es(device)}`,
  home: {
    yes: "Compartir carpeta personal",
    title: "¿Compartir toda tu carpeta personal?",
    detail: "Los bots que permitas podrán leer todo lo que hay en tu carpeta personal. Los sitios con claves, contraseñas y datos de navegadores, como .ssh y los perfiles de tus navegadores, siguen siendo privados.",
  },
};

/** `locale`: a code such as "es" or "es-ES"; a language without its own words gets English. */
export function lendingWords(locale) {
  return /^es\b/i.test(String(locale ?? "")) ? ES : EN;
}
