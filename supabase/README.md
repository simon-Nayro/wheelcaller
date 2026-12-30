# Comptes, abonnements et paiements

**Uniquement sur le projet Supabase « wheelcaller » (référence `wpcvyylroslglcexlffp`), jamais sur un autre.**

## Pour les pages du site

Dans `wc-auth.js` : `wcInscription`, `wcCodePromo`, `wcChangerEmail`, `wcRenvoyerEmail`, `wcCompte`, `wcAbonnement`,
`wcTarifs`, `wcFactures`. Les montants sont en **centimes**. En cas de refus, la réponse contient `erreur` (code) et
`message` (phrase à afficher).

`wcCompte()` (fonction SQL `mon_compte`) renvoie :

| Champ | Sens |
|---|---|
| `statut` | `inscrit` (sans carte), `essai`, `abonne`, `pause` (prévue ou en cours), `impaye`, `parti`, `offert` (accès donné par l'admin) |
| `acces` | l'écran de jeu est ouvert ou non : **seule valeur à utiliser pour ouvrir ou fermer** |
| `niveau` | formule ouverte maintenant (`elite` pendant l'essai, `null` sans accès) |
| `pack`, `pack_suivant` | formule, et formule choisie pour le prochain paiement |
| `essai_fin`, `essai_utilise` | fin de l'essai ; un seul essai par compte |
| `prochain_paiement`, `prochain_montant` | date et centimes, réductions comprises |
| `annule`, `acces_fin` | annulé, et date de fermeture |
| `pause_debut`, `pause_fin` | dates de la pause |
| `code_promo`, `carte_fin`, `is_admin`, `email` | |
| `langue` | `fr` ou `en` : langue des emails, de la page de carte et des factures |

`wcAbonnement(action, {…})` : `demarrer` {pack, code} et `carte` renvoient `{url}` ; `changer` {pack}, `annuler`,
`reprendre`, `pause`, `arreter_pause` renvoient `{ok}` (relire ensuite `wcCompte()`). `arreter_pause` pendant une pause
commencée fait payer un nouveau mois tout de suite : le dire avant de confirmer.
Retour de la page de carte : `index.html?inscription=ok` ou `?inscription=annulee`.

Langue : ajouter `langue` (`fr` ou `en`) à n'importe quel appel de `inscription` ou `abonnement` ; elle est gardée sur le compte. Absente : rien ne change
(français au départ). Changement de langue par un joueur connecté : `wcAbonnement('langue', {langue})`. `wcReprise` renvoie aussi `langue`.

Inscription : étape 1 `wcCommencer({email, password, majeur, relance})`, étape 2 `wcInscription({email, password, majeur, pack, code})`.
Case « statistiques anonymes » cochée : ajouter `stats_texte` (version du texte accepté) à l'un des deux ; sinon, ne pas l'envoyer.
Case des conditions cochée : ajouter `cgv_texte` (version des conditions, `2026-12-30`) à `wcInscription`, `wcReprendre` et `wcAbonnement('demarrer')`.
La base garde chaque accord avec la date du serveur (`private.accords_cgv`). Pas encore obligatoire.

Renonciation (conditions, 2.11) : `mon_compte()` donne `souscrit_le` et `renonciation_fin` (`null` sans contrat ou droit déjà utilisé). Bouton seulement si elle est à venir.
`wcAbonnement('renoncer', {nom})` -> `{ok:true}` : accès fermé tout de suite, tout est remboursé, accusé par email. Si Stripe ou Brevo est en panne, la demande et sa date
sont gardées et `rappels` termine à l'heure suivante. Un deuxième clic ne rembourse pas deux fois. Installée le 30/12/2026 (fonctions au commit 9c107fc).
Abus (règle de Simon, 30/12/2026, migration `anti_abus`) : un essai gratuit par compte et par carte, un seul retour après une renonciation. `mon_compte()` donne `blocage` :
`'essai'` (carte déjà vue : abonnement possible sans essai), `'compte'` (deux renonciations : plus d'abonnement), sinon `null` ; et `renonciations` (nombre, pour prévenir avant la deuxième).
Rien à afficher pour la relance (décision de Simon, 30/12/2026) : ne pas envoyer `relance`. Le n° 1, purement pratique, part tout seul, une fois.
Les n° 2 et 3 (prix, mois offert) ne partent qu'avec `relance: true`, donc avec un accord clair du joueur (CNIL). Rien ne le demande aujourd'hui : ils ne partent pas.
La politique de confidentialité doit annoncer cet email.

Lien de relance, sur `index.html` :
- `wcJeton('reprise')` non vide : `wcReprise(jeton)` donne `email`, `pack`, `essai_jours`, `offre_fin` (minuit, heure de Paris ; vide sans offre ou une fois l'offre finie : l'essai repasse alors à 7 jours), `prix_reduit` (`false` avec le mois offert : premier paiement au prix normal, et pas de code promo) ; afficher directement l'étape 2 avec la durée
  d'essai reçue, la **date et le montant du premier paiement** (promis dans l'email) et un champ « Choisis ton mot de passe », puis `wcReprendre({jeton, password, pack, code})` -> `{url}`.
  Si la réponse contient `connecter`, l'email est déjà validé : connexion, puis `wcAbonnement('demarrer', {pack, code, jeton})`.
- `wcJeton('stop-relances')` non vide : un bouton « Ne plus recevoir ces emails », puis `wcStopRelances(jeton)`.

Admin (`is_admin` obligatoire) :
- `relances` : les trois emails (`numero`, `apres_jours`, `essai_jours`, `actif`). Tous éteints au départ ; `sans_accord` : seulement le n° 1. Couper le mois offert :
  `actif = false` sur le n° 3, ou `essai_jours = 7`. L'offre part entre 9 h et 12 h et finit à minuit, contrôlé par la base.
- `sb.rpc('admin_list_users')` : joueurs, avec les champs ci-dessus et `partenaire`. Paiements d'un joueur :
  `sb.from('paiements').select('*').eq('user_id', id)` (`montant`, `rembourse`, `statut` = `paye` ou `refuse`, `le`, `facture`).
- `sb.rpc('admin_revenus')` : `encaisse_ce_mois`, `prevu_mois_prochain`, `essais_finis`, `essais_convertis`, `formules[]`, `mois[]`.
- `promo_codes` : `code`, `discount` (1 à 90 %), `mois` (1 ou 3), `limit_uses`, `uses`, `active`, `partenaire_id`.
  Un code sans `mois` ne marche pas : c'est le cas des anciens.
- `sb.rpc('admin_tirages', {p_essai})` : tirages relevés, comptés par table (`tirages`, `numeros` de 0 à 36, `creneaux` par jour et heure, `jours`, `services` = passages de croupier,
  `plus_longue`, `multis`). `WCAnalyse.table(ligne)` (`analyse.js`) en tire le verdict. `p_essai: true` : relevés faits depuis une adresse de test.
- `partenaires` : `nom`, `slug`, `type` (`part` ou `fixe`), `paliers` (`[{"des":1,"taux":20},…]`), `duree_mois`, `montant`, `actif`.
  `sb.rpc('admin_partenaires', {p_mois})` y ajoute `inscrits`, `amenes` (ont payé au moins un mois), `abonnes`, `taux`, `a_payer`, `versement`.
  Un changement de taux vaut pour les paiements suivants, jamais pour les passés. Noter un mois payé :
  `sb.from('partenaires_versements').upsert({partenaire_id, mois: '2026-12-01', montant})` (`verse_le` : aujourd'hui par défaut).
  Lien d'un partenaire : `https://wheelcaller.com/?ref=slug`.

## Mise en service (dans cet ordre, avec l'accord de Simon à chaque étape)

1. **Base** : les quatre migrations sont installées (30/12/2026).
2. **Stripe, d'abord en mode test** : clé restreinte en écriture sur Checkout Sessions, Customers, Subscriptions, Prices,
   Products, Coupons, Billing Portal, Invoices, Charges et Refunds (renonciation), et en lecture sur Invoice Payments et PaymentMethods. Les prix et réductions se créent seuls.
   Enregistrer une fois les réglages du « Customer portal ». Laisser éteint l'email de fin d'essai de Stripe (le nôtre le remplace).
   Couper les anciens liens de paiement.
3. **Fonctions** : installées le 30/12/2026 en mode test. Chacune importe le code du dépôt, figé sur un commit : pour mettre à jour, redéployer avec le nouveau commit.
   Secrets à prévoir : `STRIPE_SECRET_KEY`,
   `STRIPE_WEBHOOK_SECRET`, `BREVO_API_KEY` (droit « Transactional email » seulement), et `SITES` pour une adresse de test.
   `read-wheel` seulement si la lecture de l'écran en a besoin.
4. **Webhook Stripe** vers `/functions/v1/stripe-webhook` : `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`,
   `charge.refunded`, `customer.updated`.
5. **Supabase > Authentication** : « Confirm email » activé, mot de passe de 8 caractères minimum, Site URL
   `https://wheelcaller.com`, Redirect URLs `/app.html**` et `/index.html**` pour chaque domaine, envoi par Brevo (SMTP),
   emails « Confirm signup », « Reset password » et « Change email address » = `templates/` (objets dans `config.toml`), en français et en anglais.
6. **Rappels et relances** : migration `rappels_horaires` (tâche toutes les heures, clé gardée dans le coffre de la base). Les relances restent éteintes jusqu'à l'accord de Simon sur les textes
   (`update public.relances set actif = true where numero = 1`). Vérifier avant qu'une désinscription faite par le bouton de Brevo ne bloque pas
   l'email de confirmation ni le rappel avant paiement. À décider : combien de temps garder un compte jamais terminé.
7. **Essai complet en mode test** (horloges de test Stripe) : inscription, premier mois à prix réduit, code promo, changement
   de formule, pause et reprise, paiement refusé, annulation, remboursement. Puis passer aux clés réelles. Une clé réelle est refusée tant que le secret `STRIPE_REEL` ne vaut pas `oui`.
8. **Site** : fusionner (Vercel met en ligne tout seul). Créer le compte de Simon, puis `manuel/1_nommer_admin.sql`.
9. Tout vérifier, puis seulement `manuel/2_nettoyage_definitif.sql` (irréversible).
