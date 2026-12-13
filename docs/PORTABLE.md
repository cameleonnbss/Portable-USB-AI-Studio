# Studio portable sur une clé USB

Ce document décrit le dossier réellement testé en 1.58.0 sur Linux.

Le studio a été copié dans :

```
/tmp/Mes outils/Clé USB/Studio IA
```

Le chemin contient deux espaces (`Mes outils`, `Clé USB`) et un accent
(`Clé`). Le studio a démarré depuis cette copie, a chargé le modèle Qwen2.5
0.5B, a répondu `ACCENT158`, puis a enregistré la conversation dans le dossier
copié.

## Ce qu’il faut mettre sur la clé

Mettez **tout le dossier du studio** dans un seul dossier de la clé. Ne
séparez pas le programme des dossiers `app/` et `scripts/`.

```
Studio IA/
├─ PortableAIStudio-linux-x64      ← exécutable Linux (ou l’exécutable de votre système)
├─ linux.sh  windows.bat  mac.sh    ← lanceurs du dossier source
├─ scripts/                         ← serveur et outils
├─ app/
│  ├─ dist/                         ← interface web déjà construite
│  ├─ llm-backend/linux/cpu/        ← backend de texte pour cette machine
│  ├─ llm-models/                   ← modèles GGUF
│  ├─ chat-history/                 ← conversations
│  ├─ config/                       ← réglages
│  └─ models/                       ← modèles d’image, si vous les gardez
├─ plugins/  skills/  tools/
└─ docs/  README.md  CHANGELOG.md
```

Pour un usage sur clé, l’exécutable seul est le plus simple : il contient le
serveur et l’interface. Copiez aussi le dossier `app/` qui contient les
modèles, les conversations et les réglages.

Avec le dossier source, Linux doit avoir Node.js 18 ou plus. Avec l’exécutable,
Node.js n’est pas nécessaire sur le PC.

## Ce qui reste sur la clé

- Le programme et l’interface.
- Les backends : `app/llm-backend/`, `app/backend/`, `app/speech-backend/`.
- Les modèles : `app/llm-models/`, `app/models/`, `app/speech-models/`,
  `app/tts-models/`.
- Les conversations : `app/chat-history/`.
- Les réglages : `app/config/`.
- Les images, vidéos, transcriptions et audio générés.
- Les mises à jour préparées dans `app/updates/`.

Si la clé est retirée, ces fichiers ne sont plus accessibles. Remettez la clé
dans le même chemin, puis rouvrez le studio.

## Ce qui reste sur le PC

- Le cache et le stockage local du navigateur. Le navigateur garde une copie
  locale des conversations pour aller vite. Le studio écrit aussi la copie
  durable dans `app/chat-history/` sur la clé.
- Les fichiers exportés vont dans le dossier Téléchargements du navigateur.
- Des fichiers temporaires du système pendant l’exécution.
- Rien n’est installé dans Windows, macOS ou Linux par l’exécutable portable.
  Avec le dossier source, Node.js doit déjà être installé sur le PC.

Il n’y a pas de base de données ni de service système à installer.

## Taille totale à copier

La copie testée occupait **4 677 978 153 octets**, soit **4,4 Gio**.

Détail mesuré de cette copie :

| Dossier | Taille |
| :--- | ---: |
| `app/models` — modèles d’image | 2,4 G |
| `app/llm-models` — modèles de texte | 1,5 G |
| `app/llm-backend` — moteur llama.cpp | 61 M |
| `app/backend` — moteur d’image | 64 M |
| `app/speech-backend` — moteur vocal | 27 M |
| `app/dist` — interface | 1,2 M |
| `app/chat-history` — 30 conversations | 128 K |
| `app/config`, `scripts`, `docs`, `plugins`, `skills` | moins de 3 M |

La copie de test contenait les deux modèles Qwen2.5 et les modèles d’image.
Si vous ne gardez que le chat, vous pouvez retirer `app/models/` et
`app/backend/`, mais gardez `app/llm-models/` et `app/llm-backend/`.

Prévoyez de l’espace libre en plus pour un nouveau modèle et les réponses.
Le bouton **Verify installation** demande au moins 512 Mo libres.

## Démarrage à froid

1. Copiez le dossier complet sur la clé. Gardez son nom, par exemple
   `Mes outils/Clé USB/Studio IA`.
2. Branchez la clé sur le PC.
3. Linux, avec l’exécutable :
   ```
   cd "/media/USB/Mes outils/Clé USB/Studio IA"
   chmod +x PortableAIStudio-linux-x64
   ./PortableAIStudio-linux-x64
   ```
4. Linux, avec le dossier source :
   ```
   cd "/tmp/Mes outils/Clé USB/Studio IA"
   node scripts/exe/entry.cjs --no-browser --port 3000
   ```
   Sans `--no-browser`, le navigateur s’ouvre seul. `--port` est utile quand
   le port 1420 est déjà pris.
5. Windows : double-cliquez `PortableAIStudio-win-x64.exe` ou
   `windows.bat`. macOS : `bash mac.sh` ou l’exécutable macOS.
6. Ouvrez `http://localhost:1420` si le navigateur ne s’ouvre pas.
7. Ouvrez **Server**, puis **Verify installation**.

Les guillemets sont importants dans un terminal quand le chemin contient des
espaces. Les accents fonctionnent sur Linux ; ce chemin a été testé pour de
vrai.

## Vérifier l’installation

Dans **Server → Verify installation**, le rapport contrôle :

- le dossier du studio ;
- l’interface `app/dist/index.html` ;
- un backend llama.cpp présent ;
- au moins un modèle `.gguf` ;
- l’espace libre sur le disque, avec un minimum de 512 Mo ;
- les droits d’écriture dans le studio, `app/llm-models` et
  `app/chat-history` ;
- le nombre de conversations enregistrées.

Un résultat vert **READY** signifie que ces contrôles passent. Un résultat
**NEEDS ATTENTION** liste les contrôles en échec.

## Limites de ce test

- La copie réelle et le démarrage ont été faits sous Linux seulement.
- Les chemins Windows sont testés par un test de construction avec
  `path.win32` : séparateurs `\`, espaces et accents. Windows n’a pas été lancé.
- macOS n’a pas été lancé.
- Aucun vrai second PC n’a été utilisé. La copie a été démarrée dans un autre
  dossier de la même machine Linux.
