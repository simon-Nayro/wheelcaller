# Mise en service (dans cet ordre)

**Uniquement sur le projet Supabase « wheelcaller » (référence `wpcvyylroslglcexlffp`), jamais sur un autre
projet de la même organisation.** Avant l'étape 3 : relever les tables, colonnes et politiques existantes, les comparer
à la migration, et obtenir l'accord de Simon. La migration remplace les politiques d'accès des anciennes tables
(copie gardée dans `private.policies_backup`) ; elle n'efface aucune donnée.

1. **Vérifier les payeurs** : dans Stripe, noter les emails qui ont un abonnement actif et leur pack.
2. **Supabase > Authentication** : « Confirm email » activé, longueur minimale du mot de passe à 8,
   Site URL `https://wheelcaller.com`, et dans Redirect URLs `/app.html**` et `/index.html**` pour chaque domaine.
   « Confirm email » est obligatoire : sans lui, une adresse inventée suffit pour entrer.
   Email « Confirm signup » : objet « Valide ton email WheelCaller », contenu `templates/confirmation.html`.
   Régler l'envoi des emails par Brevo (SMTP) : l'envoi intégré de Supabase est très limité.
3. **Base** : lancer `migrations/20261229120000_comptes_securises.sql` dans un nouvel onglet SQL.
   À partir d'ici, l'ancienne version du site ne permet plus de se connecter.
4. **Fonctions** : déployer `read-wheel` et `stripe-webhook`, puis ajouter les secrets
   `ANTHROPIC_API_KEY` (une nouvelle clé), `STRIPE_SECRET_KEY` (clé restreinte, lecture des Checkout Sessions)
   et `STRIPE_WEBHOOK_SECRET`.
5. **Stripe** : créer un webhook vers `https://wpcvyylroslglcexlffp.supabase.co/functions/v1/stripe-webhook`
   avec les événements `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `customer.subscription.updated`, `customer.subscription.deleted`.
   Redirection des Payment Links : `https://wheelcaller.com/app.html?payment_success=true`.
6. **Site** : fusionner la branche (Vercel met en ligne automatiquement).
7. **Admin** : créer son compte sur le site, confirmer l'email, puis lancer `manuel/1_nommer_admin.sql`.
8. **Payeurs actuels** : dans l'admin, leur redonner leur pack. Il s'appliquera quand ils recréeront leur compte.
   Renseigner aussi leur identifiant d'abonnement Stripe, sinon une résiliation ne sera pas suivie.
9. Tout vérifier, puis seulement lancer `manuel/2_nettoyage_definitif.sql` (irréversible).

Les utilisateurs existants doivent recréer leur compte avec le même email et un nouveau mot de passe.
