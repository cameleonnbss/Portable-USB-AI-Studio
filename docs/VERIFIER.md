# Vérifier le studio sur votre PC

Ce guide contient **8 étapes**. Chaque étape donne le résultat attendu.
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

**Résultat attendu :** une fenêtre de commande affiche `Portable AI Studio 1.64.0 — starting…`, puis une adresse `http://localhost:…`. Le navigateur s’ouvre sur le studio.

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
