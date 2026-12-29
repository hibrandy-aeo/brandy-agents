// What a click or a key on a web page would do: send, publish, spend, delete, or nothing that
// lasts. The answer goes to the user's guardrails. When in doubt, it counts as a change.

const set = (text) => new Set(text.trim().split(/\s+/));

const SPEND = set(`buy pay purchase order checkout donate subscribe upgrade bid renew topup fund deposit reorder
  kaufen bezahlen bestellen zahlungspflichtig abonnieren comprar pagar pedir suscribirse acheter payer commander abonner
  assinar acquista compra paga ordina abbonati kopen betalen abonneren`);
const DELETE = set(`delete remove discard trash erase unpublish deactivate revoke unfollow unsubscribe disconnect
  löschen entfernen verwerfen entfolgen kündigen eliminar borrar descartar supprimer effacer retirer désabonner
  excluir apagar remover elimina rimuovi cancella verwijderen ontvolgen`);
const SEND = set(`send invite connect email resend
  senden absenden verschicken einladen enviar invitar envoyer inviter convidar invia invita verzenden versturen uitnodigen`);
const PUBLISH = set(`publish tweet repost retweet follow like upvote downvote vote apply approve launch confirm deploy activate
  enable endorse react recommend rate enroll authorize accept agree
  veröffentlichen folgen bestätigen freigeben gefällt publicar seguir confirmar aprobar publier suivre confirmer valider
  aprovar pubblica segui conferma publiceren volgen bevestigen`);
/** These open a window as often as they finish something. They count once there is a text to send. */
const WITH_TEXT_SEND = set('reply message contact answer antworten responder répondre rispondi beantwoorden');
const WITH_TEXT = set(`post comment share submit save update add create done ok yes schedule finish register join start quote edit
  posten kommentieren teilen speichern erstellen fertig hinzufügen planen compartir guardar crear comentar listo añadir programar
  partager enregistrer créer commenter terminer ajouter planifier compartilhar salvar criar adicionar agendar
  condividi salva crea commenta aggiungi plaatsen delen opslaan maken toevoegen reageren inplannen`);
const SIGN_IN = /\b(sign|log) ?(in|on)\b|\blogin\b|anmelden|einloggen|iniciar sesión|se connecter|connexion|entrar|accedi|inloggen/i;
const SIGN_OUT = /\b(sign|log) ?(out|off)\b|\blogout\b|abmelden|cerrar sesión|déconne|\bsair\b|\besci\b|uitloggen/i;
const ENDS = /\b(cancel|close|end|stop|terminate|clear|reset|archive|block|report)\b.*\b(subscription|plan|account|membership|order|campaign|ad|all|chat|conversation|page|user|post)\b/i;
const MONEY = /\b(budget|bids?|campaigns?|ads?|payment|invoice|subscription|billing)\b/i;
const CHECKOUT = /\/(checkout|payment|pay|billing|order|kasse|cart)\b/i;
const HARMLESS = set(`cancel close back next previous more menu search filter sort expand collapse show hide view open see details
  preview bold italic underline emoji gif photo image video media attach upload browse zoom play pause mute skip learn help
  abbrechen schließen zurück weiter cancelar cerrar atrás siguiente annuler fermer retour suivant fechar voltar próximo
  annulla chiudi indietro avanti annuleren sluiten terug volgende`);

const words = (text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * `control` is what the extension says about a control: its name, role, form, the text that is
 * waiting to go out with it, and if the page has boxes for a password or a card.
 */
export function clickKind(control) {
  const { name, role, type, href, draft, form, consent, card, url } = control;
  const all = words(name);
  // In long names, such as a whole card or a headline, only the start says what it does.
  const key = all.length <= 6 ? all : all.slice(0, 2);
  const has = (list) => key.some((word) => list.has(word));
  const plainLink = role === 'link' && /^https?:/.test(href);

  if (['text box', 'checkbox', 'radio', 'option', 'combobox', 'choice', 'tab', 'slider', 'textbox', 'searchbox', 'file box'].includes(role)) return '';
  if (plainLink && all.length > 4) return '';
  if (SIGN_OUT.test(name)) return 'publish';
  if (consent && !draft && !has(DELETE) && !has(SPEND) && !has(SEND)) return '';
  if (has(DELETE) || ENDS.test(name)) return 'delete';
  if (has(SPEND) || /place order|start (free )?trial|get started for \$|add funds/i.test(name)) return plainLink && !card ? '' : 'spend';
  if (role === 'switch') return MONEY.test(name) ? 'spend' : 'publish';
  if (plainLink) return '';

  const harmless = has(HARMLESS);
  if ((card || CHECKOUT.test(new URL(url).pathname)) && !harmless && (type === 'submit' || has(PUBLISH) || has(WITH_TEXT))) return 'spend';
  if (has(PUBLISH) && MONEY.test(name)) return 'spend';
  if (has(SEND)) return 'send';
  if (has(PUBLISH)) return 'publish';
  if (control.search || form?.search) return '';
  if (draft) {
    if (MONEY.test(name) && has(WITH_TEXT)) return 'spend';
    if (has(WITH_TEXT_SEND)) return 'send';
    if (has(WITH_TEXT)) return 'publish';
    if (harmless) return '';
    // No name, or a name in a script we have no words for, right beside a text that is ready.
    if (type === 'submit' || !/\p{Script=Latin}/u.test(name) || name === 'no name') return form?.method === 'get' ? '' : 'publish';
  }
  return '';
}

/** Enter and Space press the control that has the keys. In a box for text, Enter sends it. */
export function keyKind(key, control, inside) {
  if (key !== 'Enter' && key !== 'Space') return '';
  if (inside) return 'publish'; // A page inside the page has the keys, and we can't see which control.
  if (!control) return '';
  if (control.role !== 'text box') return clickKind(control);
  if (key === 'Space' || control.search || control.form?.search || !control.draft) return '';
  if (control.card) return 'spend';
  if (control.multiline) return 'send';
  return control.form?.method === 'get' ? '' : 'publish';
}

/** Signing in stays with the user. */
export const signsIn = (control) => control.login && (SIGN_IN.test(control.name) || control.type === 'submit' || control.role === 'text box');

/** A question of the page itself, such as "Delete this post?". */
export function questionKind(message) {
  const all = words(message);
  if (all.some((word) => DELETE.has(word)) || ENDS.test(message)) return 'delete';
  if (all.some((word) => SPEND.has(word))) return 'spend';
  return all.some((word) => SEND.has(word)) ? 'send' : 'publish';
}
