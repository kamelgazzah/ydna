// V0.8.97 — empreinte du mot de passe de la connexion de secours (npm run rescue:hash).
// Le mot de passe est tapé sans s'afficher, deux fois ; seule l'empreinte (scrypt) est écrite : copiez-la dans Render,
// variable RESCUE_ADMIN_PASSWORD_HASH. Le mot de passe n'est enregistré nulle part.
import readline from "node:readline";
import { makeHashOnly } from "./rescue-hash-lib.mjs";

function ask(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.includes(question)) rl.output.write(s); };   // nothing typed is echoed
    rl.question(question, answer => { rl.close(); process.stdout.write("\n"); resolve(answer); });
  });
}

const a = await ask("Mot de passe de secours (12 caractères au moins) : ");
if (a.length < 12) { console.error("Trop court : 12 caractères au moins."); process.exit(1); }
const b = await ask("Retapez-le : ");
if (a !== b) { console.error("Les deux saisies diffèrent."); process.exit(1); }
console.log("\nEmpreinte à copier dans Render (variable RESCUE_ADMIN_PASSWORD_HASH) :\n");
console.log(makeHashOnly(a));
console.log("\nAjoutez aussi RESCUE_ADMIN_EMAIL = l’adresse e-mail de connexion de secours.");
