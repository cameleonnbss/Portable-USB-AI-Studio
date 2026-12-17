# Vérifier le studio sur votre PC

Ce guide contient **10 étapes**. Chaque étape donne le résultat attendu.
Faites-les dans l’ordre. Si un résultat diffère, notez l’étape et le message affiché.

## 1. Télécharger les fichiers

Ouvrez la page **Releases** du projet. Téléchargez le fichier de votre système :

- Windows : `PortableAIStudio-win-x64.exe`
- Linux : `PortableAIStudio-linux-x64`
- macOS Apple Silicon : `PortableAIStudio-macos-arm64`
- macOS Intel : `PortableAIStudio-macos-x64`

Téléchargez aussi `SHA256SUMS.txt`.

**Résultat attendu :** le fichier est présent et sa taille est proche de celle indiquée dans la release.

## 2. Vérifier le fichier téléchargé

Windows, dans PowerShell :

```powershell
Get-FileHash .\PortableAIStudio-win-x64.exe -Algorithm SHA256
```

Linux, dans le dossier des téléchargements :

```bash
sha256sum -c SHA256SUMS.txt --ignore-missing
```

Comparez la valeur avec la ligne du fichier dans `SHA256SUMS.txt`.

**Résultat attendu :** les deux valeurs sont identiques. Linux affiche `OK`.

## 3. Lancer le studio

Mettez le fichier dans un dossier de la clé USB. Gardez ce dossier sur la clé.

- Windows : double-cliquez sur `PortableAIStudio-win-x64.exe`.
- Linux : `chmod +x PortableAIStudio-linux-x64` puis `./PortableAIStudio-linux-x64`.
- macOS : `chmod +x PortableAIStudio-macos-arm64` puis `./PortableAIStudio-macos-arm64`.

**Résultat attendu :** une fenêtre de commande affiche `Portable AI Studio 1.90.0 — starting…`, puis une adresse `http://localhost:…`. Le navigateur s’ouvre sur le studio.

## 4. Lire le guide de démarrage

Au premier lancement, le guide doit s’ouvrir seul dans la langue choisie. Lisez les étapes. Fermez le guide. Cliquez sur **Aide** dans le menu. Rechargez la page.

**Résultat attendu :** le guide montre 4 étapes dans une seule langue, celle du studio. Le lien **Aide** le rouvre. Après rechargement, il ne s’ouvre plus tout seul.

## 5. Télécharger un petit modèle

Ouvrez **Chat**. Sans modèle installé, l’écran **Start your first chat** montre les 3 étapes. Choisissez **Qwen 2.5 0.5B Instruct** et lancez le téléchargement. Vous pouvez aussi passer par **Gestionnaire de modèles**.

**Résultat attendu :** la taille et une durée estimée sont affichées avant le clic. La progression atteint 100 %, puis la liste des modèles se met à jour sans recharger la page. Le fichier `.gguf` est dans `app/llm-models/`.

## 6. Charger le modèle et écrire

Chargez Qwen2.5 0.5B. Ouvrez **Chat**. Écrivez : `What is 2+2? Answer with the number only.`

**Résultat attendu :** la réponse contient `4`. La réponse affiche un nombre de tokens et un temps en millisecondes.

## 7. Tester une longue consigne

Ouvrez **Instructions & settings**. Dans PowerShell, copiez 7 990 caractères :

```powershell
("A" * 7990) | Set-Clipboard
```

Collez le texte dans le champ de consigne. Fermez le panneau. Rechargez la page.

**Résultat attendu :** le compteur affiche `7 990 / 8 000` avant et après le rechargement. Le texte n’est pas raccourci.

## 8. Exporter et importer la bibliothèque

Dans **Instructions & settings**, cliquez sur **Export**. Gardez le fichier JSON. Ouvrez une fenêtre de navigation privée sur le studio. Dans la bibliothèque, cliquez sur **Import** et choisissez le fichier.

**Résultat attendu :** un fichier `.json` est créé. Après import, les consignes existantes sont conservées, les nouvelles sont ajoutées, et aucun nom n’est dupliqué. Après rechargement, la bibliothèque garde les mêmes consignes.

## 9. Vérifier la clé avant de la prêter

Ouvrez **Réglages → Espace sur la clé**. Lisez l’espace libre et la barre
d’occupation. Sous 2 Go, la carte affiche un avertissement ; sous 512 Mo, elle
dit que la clé est presque pleine.

Lancez une deuxième copie du studio sur la même clé (deuxième fenêtre ou autre
machine). La deuxième copie doit afficher « Another Portable AI Studio is already
running on this key » et s’arrêter. La première continue de fonctionner.

**Résultat attendu :** la carte donne des chiffres réels. La deuxième copie
n’écrit rien et ne dépasse pas les données de la première.

## 10. Comprendre ce qui a été testé ici

| Système | Exécutable construit | Exécuté pendant la mise au point |
| --- | --- | --- |
| Linux x64 | oui | oui (démarrage, `/api/version`, arrêt) |
| Windows x64 | oui | non (pas de Windows sur la machine de test) |
| macOS arm64 | oui, signé ad-hoc (ldid) | non |
| macOS x64 | oui, signé ad-hoc (ldid) | non |

`studio.cmd` garde son comportement : il vérifie Node.js, lance
`scripts\exe\entry.cjs` avec le chemin entre guillemets et rend le code de
sortie. Ses fins de ligne sont maintenant CRLF, comme `windows.bat`.

Les conversations sont vérifiées à chaque démarrage. Un fichier abîmé est
restauré depuis sa copie `.bak` ; s’il n’y a aucune copie lisible, il est
déplacé dans `app/chat-history/corrupt/` et son nom apparaît dans **Réglages →
Espace sur la clé**.
