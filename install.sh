#!/usr/bin/env bash
# weevils installer — one command on a fresh Linux machine or VPS, or on a Mac (Apple Silicon or Intel).
# Idempotent: run it again to update. Runs under the bash 3.2 that macOS ships: no associative array, no mapfile.
#
#   git clone https://github.com/Sc4rville/weevils ~/weevils && cd ~/weevils && ./install.sh
#   curl -fsSL https://raw.githubusercontent.com/Sc4rville/weevils/main/install.sh | bash
#   … | bash -s -- --secondary <ssh host of the main machine>      (a second machine, federated by the main one)
#   ./install.sh --agent      run by an AI agent (see AGENTS.md): no questions, ends with a machine-readable summary
#
# Options: --yes  --agent  --name <first name>  --lang en|fr  --domain <host> | --url <https://…> | --lan | --tailscale | --funnel | --no-link
#          --port <n>  --dir <path>  --secondary <ssh-host>  --machine <id>  --no-update  --ask-permissions | --no-ask-permissions  --no-auto-update  --uninstall [--purge]  --help
# The messages are plain variables read by name in t(): shellcheck can't see that they are used.
# shellcheck disable=SC2034
set -euo pipefail
# Whatever file this output goes to (~/weevils-install.log) is the user's alone: it never holds the access code (the
# login link goes to ~/.local/share/weevils/login-link), but it says what this machine has.
for _fd in 1 2; do _out=$(readlink "/proc/$$/fd/$_fd" 2>/dev/null || true); [ -n "$_out" ] && [ -f "$_out" ] && [ -O "$_out" ] && chmod 600 "$_out" 2>/dev/null || true; done
[ ! -f "$HOME/weevils-install.log" ] || [ ! -O "$HOME/weevils-install.log" ] || chmod 600 "$HOME/weevils-install.log" 2>/dev/null || true
unset _fd _out

# Where this script lives when it runs from a clone (empty when piped from curl). Read here: inside a function,
# bash reports "bash" for a script that comes from stdin.
WEEVILS_SELF=${BASH_SOURCE[0]:-}
WEEVILS_ARGS=("$@")

# The whole installer is one function, called on the last line: a download cut short runs nothing at all.
# The call takes no arguments (they are in WEEVILS_ARGS) and no prefix of its name is a command, so even the last
# line cut in the middle either runs everything with your options or nothing.
_weevils_install() {
# Linux and macOS, checked before anything else.
OS=$(uname -s)
case "$OS" in
  Linux | Darwin) ;;
  *)
    case "${LC_ALL:-${LANG:-}}" in
      fr*) echo "weevils s'installe sur Linux (un VPS, une VM Linux, ou WSL2 sous Windows) et sur macOS." >&2 ;;
      *) echo "weevils installs on Linux (a VPS, a Linux VM, or WSL2 on Windows) and on macOS." >&2 ;;
    esac
    exit 1 ;;
esac
set -- ${WEEVILS_ARGS[@]+"${WEEVILS_ARGS[@]}"}
# An Apple Silicon Mac whose terminal runs under Rosetta (Terminal set to « Open using Rosetta », an Intel shell): every
# tool here would say x86_64, so it would get the Intel Node.js and Homebrew's Intel refusal. The installer starts again
# as the Mac really is (sysctl.proc_translated=1: translated; Claude Code's and Bun's installers check the same).
if [ "$OS" = Darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null)" = 1 ] && [ -z "${WEEVILS_NATIVE:-}" ] && [ -f "$0" ] && /usr/bin/arch -arm64 /usr/bin/true 2>/dev/null; then
  WEEVILS_NATIVE=1 exec /usr/bin/arch -arm64 /bin/bash "$0" "$@"
fi
# weevils' own checks on this machine (http://127.0.0.1:…) never go through a proxy set in the terminal (http_proxy,
# a VPN's, a company's): curl sends even 127.0.0.1 there, and a running weevils looked like one that does not answer.
export no_proxy="127.0.0.1,localhost,::1${no_proxy:+,$no_proxy}" NO_PROXY="127.0.0.1,localhost,::1${NO_PROXY:+,$NO_PROXY}"
REPO_URL=${WEEVILS_REPO:-https://github.com/Sc4rville/weevils.git}
SELF=$WEEVILS_SELF
ARGS=("$@")
# PATH as the user has it (the install may prepend ~/.local/bin for itself): the end screen checks wv is reachable.
ORIG_PATH=$PATH

# ---------------------------------------------------------------- messages (English, French)

# One plain variable per message (EN_<key>, FR_<key>), read by t(): bash 3.2 has no associative array.
EN_title="let's set weevils up on this machine: a few minutes, nothing for you to do"
FR_title="on installe weevils sur cette machine : quelques minutes, tu n'as rien à faire"
EN_usage="usage: install.sh [--yes | --agent] [--name <first name>] [--lang en|fr] [--domain <host> | --url <https://…> | --lan | --tailscale | --funnel | --no-link] [--port <n>] [--dir <path>] [--secondary <ssh-host>] [--machine <id>] [--no-update] [--ask-permissions | --no-ask-permissions] [--no-auto-update] | --uninstall [--purge]"
FR_usage="usage : install.sh [--yes | --agent] [--name <prénom>] [--lang en|fr] [--domain <hôte> | --url <https://…> | --lan | --tailscale | --funnel | --no-link] [--port <n>] [--dir <dossier>] [--secondary <hôte-ssh>] [--machine <id>] [--no-update] [--ask-permissions | --no-ask-permissions] [--no-auto-update] | --uninstall [--purge]"
EN_s_system="the tools weevils needs"
FR_s_system="les outils dont weevils a besoin"
EN_no_tty="no terminal to ask questions: default answers, and no to anything that installs (run with --yes or from a terminal)"
FR_no_tty="pas de terminal pour poser des questions : réponses par défaut, et non à tout ce qui installe (lance avec --yes ou depuis un terminal)"
EN_no_tty_no="no terminal to answer: taken as no. Run with --yes or from a terminal."
FR_no_tty_no="pas de terminal pour répondre : je prends ça pour un non. Lance avec --yes ou depuis un terminal."
EN_root_warn="running as root: Claude Code wants a regular user to work on its own, so here your agents will ask before acting. A regular user with sudo is better."
FR_root_warn="lancé en root : Claude Code veut un utilisateur normal pour bosser en autonomie, donc ici tes agents te demanderont avant d'agir. Un utilisateur normal avec sudo, c'est mieux."
EN_wsl="WSL detected: your phone can't reach WSL as is. Use Tailscale (on Windows or in WSL), or networkingMode=mirrored in %UserProfile%\\.wslconfig; add vmIdleTimeout=-1 there too, or WSL stops (and weevilsd with it) when no terminal is open."
FR_wsl="WSL détecté : ton téléphone ne peut pas joindre WSL tel quel. Passe par Tailscale (sous Windows ou dans WSL), ou networkingMode=mirrored dans %UserProfile%\\.wslconfig ; ajoute aussi vmIdleTimeout=-1, sinon WSL s'arrête (et weevilsd avec) quand aucun terminal n'est ouvert."
EN_no_sudo="installing packages needs root: run as root, or install sudo."
FR_no_sudo="installer des paquets demande root : lance en root, ou installe sudo."
EN_sudo_pw="this step needs root and sudo asks for a password, which can't be typed here. Run the same command once in a terminal (it asks for the password), or install these first:"
FR_sudo_pw="cette étape demande root et sudo veut un mot de passe, impossible à taper ici. Lance la même commande une fois dans un terminal (elle demandera le mot de passe), ou installe d'abord :"
EN_agent_next="for the agent: now read AGENTS.md in this folder, steps 6 and 7, and end with the short message it describes, in the user's language (no commands, no technical notes):"
FR_agent_next="pour l'agent : lis maintenant AGENTS.md dans ce dossier, étapes 6 et 7, et termine par le court message qu'il décrit, dans la langue de l'utilisateur (pas de commandes, pas de notes techniques) :"
EN_agent_mode="run by an agent: no questions, no colours, a summary at the end"
FR_agent_mode="lancé par un agent : pas de questions, pas de couleurs, un résumé à la fin"
EN_no_pm="no supported package manager (apt, dnf, pacman, zypper, apk). Install these by hand, then run me again:"
FR_no_pm="pas de gestionnaire de paquets connu (apt, dnf, pacman, zypper, apk). Installe-les à la main, puis relance-moi :"
EN_pm_failed="one tool weevils needs didn’t install on this computer:"
FR_pm_failed="un outil dont weevils a besoin ne s'est pas installé sur cet ordinateur :"
EN_step_failed="the install paused at this step:"
FR_step_failed="l'installation s'est arrêtée à cette étape :"
EN_fix_it="This should sort it out:"
FR_fix_it="Ça devrait régler ça :"
EN_missing="missing here:"
FR_missing="il manque ici :"
EN_ask_pkgs="add them now?"
FR_ask_pkgs="je les ajoute ?"
EN_installing="adding"
FR_installing="j'ajoute"
EN_refused="can't go on without them. Install them, then run me again."
FR_refused="impossible de continuer sans eux. Installe-les, puis relance-moi."
EN_node_old="needs Node.js >= 22.18 (found:"
FR_node_old="il faut Node.js >= 22.18 (trouvé :"
EN_ask_node="install Node.js 22?"
FR_ask_node="j'installe Node.js 22 ?"
EN_node_hint="install Node.js 22 or newer (https://nodejs.org), then run me again."
FR_node_hint="installe Node.js 22 ou plus récent (https://nodejs.org), puis relance-moi."
EN_npm_nosudo="npm is missing and installing it needs root: install npm (or Node.js from https://nodejs.org), then run me again."
FR_npm_nosudo="npm manque et l'installer demande root : installe npm (ou Node.js depuis https://nodejs.org), puis relance-moi."
EN_tmux_old="tmux >= 3.2 is needed (found"
FR_tmux_old="il faut tmux >= 3.2 (trouvé :"
EN_tmux_hint="install a newer tmux (your distribution's backports, or build it), then run me again."
FR_tmux_hint="installe un tmux plus récent (backports de ta distribution, ou compilé), puis relance-moi."
EN_no_claude="Claude Code isn't here yet: weevils runs your agents on it, so I'm adding it (Anthropic's official installer)."
FR_no_claude="Claude Code n'est pas encore là : weevils fait tourner tes agents dessus, donc je l'ajoute (installateur officiel d'Anthropic)."
EN_ask_claude="install Claude Code now (official installer, into ~/.local/bin)?"
FR_ask_claude="j'installe Claude Code maintenant (installateur officiel, dans ~/.local/bin) ?"
EN_claude_failed="Claude Code didn't install this time. No worries: weevboss offers it again in the app."
FR_claude_failed="Claude Code ne s'est pas installé cette fois. Pas grave : weevboss te le repropose dans l'app."
EN_claude_later="Claude Code can come later: weevboss offers it in the app."
FR_claude_later="Claude Code peut venir plus tard : weevboss te le propose dans l'app."
EN_codex_opt="Codex (optional), to install it:"
FR_codex_opt="Codex (optionnel), pour l'installer :"
EN_s_source="getting weevils"
FR_s_source="récupération de weevils"
EN_cloning="cloning into"
FR_cloning="clonage dans"
EN_updating="updating"
FR_updating="mise à jour de"
EN_no_pull="local changes or no upstream: keeping this version (no git pull)"
FR_no_pull="modifs locales ou pas de branche suivie : je garde cette version (pas de git pull)"
EN_pull_failed="git pull failed: keeping this version"
FR_pull_failed="git pull a échoué : je garde cette version"
EN_not_repo="exists but is not a weevils clone: pick another --dir"
FR_not_repo="existe mais n'est pas un clone de weevils : choisis un autre --dir"
EN_s_config="saving the language and network settings for weevils"
FR_s_config="enregistrement de la langue et des réglages réseau de weevils"
EN_port_busy="port taken, weevils uses the next free pair:"
FR_port_busy="port déjà pris, weevils prend la paire libre suivante :"
EN_cfg_new="settings saved"
FR_cfg_new="réglages enregistrés"
EN_cfg_kept="your settings are kept"
FR_cfg_kept="tes réglages sont gardés"
EN_s_build="building the web app on this machine"
FR_s_build="construction de l’application web sur cette machine"
EN_deps_ok="everything it needs is already in place"
FR_deps_ok="tout ce qu'il lui faut est déjà là"
EN_build_ok="the app is already built for this version"
FR_build_ok="l'app est déjà prête pour cette version"
EN_s_service="setting up weevils to run in the background for your phone"
FR_s_service="configuration de weevils pour répondre au téléphone en arrière-plan"
EN_bg_mode="no service manager here (a container, WSL…): weevils runs in the background, and comes back after a restart through a line in your crontab."
FR_bg_mode="pas de gestionnaire de services ici (un conteneur, WSL…) : weevils tourne en fond, et revient après un redémarrage grâce à une ligne dans ta crontab."
EN_cron_added="auto-start at boot added to your crontab (@reboot)"
FR_cron_added="démarrage au boot ajouté à ta crontab (@reboot)"
EN_s_https="a secure address (HTTPS)"
FR_s_https="une adresse sécurisée (HTTPS)"
EN_caddy_nopm="Caddy could not be installed here: install it by hand (https://caddyserver.com/docs/install), then run me again."
FR_caddy_nopm="Caddy n'a pas pu être installé ici : installe-le à la main (https://caddyserver.com/docs/install), puis relance-moi."
EN_caddy_nosudo="the HTTPS site in /etc/caddy needs sudo: kept as it is."
FR_caddy_nosudo="le site HTTPS dans /etc/caddy demande sudo : laissé tel quel."
EN_ask_ufw="ufw is active: open ports 80 and 443 for HTTPS?"
FR_ask_ufw="ufw est actif : j'ouvre les ports 80 et 443 pour le HTTPS ?"
EN_https_nodns="does not resolve yet: point a DNS A/AAAA record to this machine, then run me again. Check with: getent ahosts"
FR_https_nodns="ne se résout pas encore : fais pointer un enregistrement DNS A/AAAA vers cette machine, puis relance-moi. Vérifie avec : getent ahosts"
EN_https_down="does not answer yet: check the DNS record, ports 80 and 443 (ufw, your provider's firewall), and: sudo journalctl -u caddy -n 30"
FR_https_down="ne répond pas encore : vérifie l'enregistrement DNS, les ports 80 et 443 (ufw, pare-feu de l'hébergeur), et : sudo journalctl -u caddy -n 30"
EN_caddy_bad="Caddy refuses the new config: previous Caddyfile restored, HTTPS skipped."
FR_caddy_bad="Caddy refuse la nouvelle config : ancien Caddyfile remis, HTTPS laissé de côté."
EN_web_busy="already answers on ports 80/443 of this server: weevils leaves it as it is and installs no Caddy (to reach weevils through it, have it forward to 127.0.0.1:4179, then run me again with --url https://<your domain>)."
FR_web_busy="répond déjà sur les ports 80/443 de ce serveur : weevils n'y touche pas et n'installe pas Caddy (pour passer par lui, fais-le renvoyer vers 127.0.0.1:4179, puis relance-moi avec --url https://<ton domaine>)."
EN_waiting="starting weevils"
FR_waiting="weevils démarre"
EN_s_phone="its address for your phone"
FR_s_phone="son adresse pour ton téléphone"
EN_phone_ok="your phone reaches it from anywhere, with your link"
FR_phone_ok="ton téléphone le rejoint de partout, avec ton lien"
EN_phone_later="not right now: weevils opens on this computer, and weevboss links your phone later"
FR_phone_later="pas pour l'instant : weevils s'ouvre sur cet ordinateur, et weevboss reliera ton téléphone ensuite"
EN_on_phone="on your phone, scan this code or open the link (it logs you in: keep it to yourself)"
FR_on_phone="sur ton téléphone, scanne ce code ou ouvre le lien (il te connecte : garde-le pour toi)"
EN_opened_here="weevils just opened in your browser"
FR_opened_here="weevils vient de s'ouvrir dans ton navigateur"
EN_open_here="open this link in your browser (it logs you in: keep it to yourself)"
FR_open_here="ouvre ce lien dans ton navigateur (il te connecte : garde-le pour toi)"
EN_phone_by_boss="your phone comes next: weevboss links it for you"
FR_phone_by_boss="ton téléphone, ensuite : weevboss le relie pour toi"
EN_down_crash="weevils' background program crashes as soon as it starts, so it never answers"
FR_down_crash="le programme de fond de weevils plante dès son lancement, il ne répond donc jamais"
EN_down_port="another program on this machine already uses weevils' port ({n}), so weevils can't start"
FR_down_port="un autre programme de cette machine utilise déjà le port de weevils ({n}), weevils ne peut donc pas démarrer"
EN_down_slow="weevils' background program did not answer within 2 minutes"
FR_down_slow="le programme de fond de weevils n'a pas répondu en 2 minutes"
EN_down_again="Paste the same line again in a minute: it picks up where it stopped."
FR_down_again="Recolle la même ligne dans une minute : elle reprend là où elle s'est arrêtée."
EN_down_tell="Pasting the same line again won't change this: send this message to whoever gave you the link."
FR_down_tell="Recoller la même ligne n'y changera rien : envoie ce message à la personne qui t'a donné le lien."
EN_ready="weevils is ready"
FR_ready="weevils est prêt"
EN_almost_login="almost there: Claude Code still has to be signed in, weevboss does it with you in the app"
FR_almost_login="presque fini : il reste à connecter Claude Code, weevboss le fait avec toi dans l'app"
EN_almost_install="almost there: Claude Code is still missing, weevboss helps you add it in the app"
FR_almost_install="presque fini : il manque encore Claude Code, weevboss t'aide à l'ajouter dans l'app"
EN_no_path="~/.local/bin is not in your PATH: wv won't be found. Fix:"
FR_no_path="~/.local/bin n'est pas dans ton PATH : wv sera introuvable. Pour corriger :"
EN_address="address"
FR_address="adresse"
EN_link="login link"
FR_link="lien de connexion"
EN_unreachable="your phone can't reach this yet: weevilsd listens on 127.0.0.1 only. Pick a way in:"
FR_unreachable="ton téléphone ne peut pas encore y accéder : weevilsd n'écoute que sur 127.0.0.1. Choisis un accès :"
EN_via_domain="a domain pointing to this machine (HTTPS, recommended): run me again with"
FR_via_domain="un domaine qui pointe vers cette machine (HTTPS, recommandé) : relance-moi avec"
EN_via_tailscale="Tailscale (phone and machine on the same tailnet, HTTPS):"
FR_via_tailscale="Tailscale (téléphone et machine sur le même tailnet, HTTPS) :"
EN_via_lan="same Wi-Fi at home, plain http (never on a VPS): run me again with"
FR_via_lan="même Wi-Fi à la maison, en http simple (jamais sur un VPS) : relance-moi avec"
EN_via_tunnel="from a computer, an SSH tunnel, then the link above:"
FR_via_tunnel="depuis un ordi, un tunnel SSH, puis le lien ci-dessus :"
EN_lan_public="WARNING: this address is not a private network address. Over plain http the access code and everything you do travel in clear on the internet. Use --domain instead."
FR_lan_public="ATTENTION : cette adresse n'est pas une adresse de réseau privé. En http simple, le code d'accès et tout ce que tu fais passent en clair sur internet. Prends plutôt --domain."
EN_lan_https="over plain http, the phone allows neither the microphone nor notifications: HTTPS (--domain or Tailscale) brings them."
FR_lan_https="en http simple, le téléphone n'autorise ni le micro ni les notifications : le HTTPS (--domain ou Tailscale) les apporte."
EN_next="next, on your phone: scan the QR code (or open the link), then iPhone: Share → Add to Home Screen; Android: ⋮ → Install app. weevboss welcomes you there and walks you through the rest."
EN_next_local="next, on your phone: give it a way in first (one of the ways above), then open the link and add it to the home screen (iPhone: Share → Add to Home Screen; Android: ⋮ → Install app). weevboss walks you through the rest."
EN_laptop="this is a laptop: your agents stop when it sleeps. weevboss will suggest a small VPS so they work overnight."
FR_next="ensuite, sur ton téléphone : scanne le QR code (ou ouvre le lien), puis iPhone : Partager → Sur l'écran d'accueil ; Android : ⋮ → Installer l'application. weevboss t'y accueille et te guide pour la suite."
FR_next_local="ensuite, sur ton téléphone : donne-lui d'abord un chemin (un des chemins ci-dessus), puis ouvre le lien et ajoute-le à l'écran d'accueil (iPhone : Partager → Sur l'écran d'accueil ; Android : ⋮ → Installer l'application). weevboss te guide pour la suite."
FR_laptop="c'est un portable : tes agents s'arrêtent quand il se met en veille. weevboss te proposera un petit VPS pour qu'ils bossent la nuit."
# The last lines of the end screen: what is already in the app, and the first thing to try ({n}: a number).
EN_have_projects="already in the app: your {n} Claude Code projects of the last few days, with their sessions"
FR_have_projects="déjà dans l'app : tes {n} projets Claude Code de ces derniers jours, avec leurs sessions"
EN_have_project1="already in the app: your Claude Code project of the last few days, with its sessions"
FR_have_project1="déjà dans l'app : ton projet Claude Code de ces derniers jours, avec ses sessions"
EN_have_repos="your {n} repos in ~/projects are ready: weevboss can start a session in any of them"
FR_have_repos="tes {n} repos de ~/projects sont prêts : weevboss peut lancer une session dans n'importe lequel"
EN_try_write='first thing to try: open the app and write to weevboss, in the field at the top ("tell me what to do"):'
FR_try_write="à essayer en premier : ouvre l'app et écris à weevboss, dans le champ du haut (« dis-moi quoi faire ») :"
EN_try_voice="first thing to try: open the app, tap the weevboss logo at the top and say:"
FR_try_voice="à essayer en premier : ouvre l'app, touche le logo de weevboss en haut et dis :"
EN_try_projects='"what are my projects up to?"'
FR_try_projects="« où en sont mes projets ? »"
EN_try_new='"what can you do for me?"'
FR_try_new="« qu'est-ce que tu peux faire pour moi ? »"
EN_secondary_ok="All set ✓ Head back to your phone, in the weevils app: your machine “{n}” is there."
FR_secondary_ok="C'est bon ✓ Retourne sur ton téléphone, dans l'app weevils : ta machine « {n} » y est."
EN_secondary_next="Claude Code isn't signed in here yet: weevboss offers to do it with you, right in the app."
FR_secondary_next="Claude Code n'est pas encore connecté ici : weevboss te propose de le faire avec toi, directement dans l'app."
EN_ssh_fail="can't reach the main machine without a password. Set up an SSH key, then run me again:"
FR_ssh_fail="impossible de joindre la machine principale sans mot de passe. Mets une clé SSH en place, puis relance-moi :"
EN_bad_opt="invalid value:"
FR_bad_opt="valeur invalide :"
EN_node_shadow="an older node comes first in your PATH; weevils uses the new one in /usr/bin. Remove the old one if you can:"
FR_node_shadow="un node plus ancien passe en premier dans ton PATH ; weevils prend le nouveau dans /usr/bin. Enlève l'ancien si tu peux :"
EN_yes="Y/n"
FR_yes="O/n"
EN_s_uninstall="removing weevils"
FR_s_uninstall="désinstallation de weevils"
EN_ask_uninstall="remove weevils from this machine (service, commands, hooks, HTTPS site)?"
FR_ask_uninstall="je retire weevils de cette machine (service, commandes, hooks, site HTTPS) ?"
EN_un_service="service stopped and removed"
FR_un_service="service arrêté et retiré"
EN_un_hooks="weevils hooks removed from ~/.claude/settings.json"
FR_un_hooks="hooks weevils retirés de ~/.claude/settings.json"
EN_un_bin="commands removed from ~/.local/bin"
FR_un_bin="commandes retirées de ~/.local/bin"
EN_un_cron="@reboot line removed from your crontab"
FR_un_cron="ligne @reboot retirée de ta crontab"
EN_un_caddy="HTTPS site removed from Caddy"
FR_un_caddy="site HTTPS retiré de Caddy"
EN_un_caddy_sudo="removing the HTTPS site needs sudo: remove /etc/caddy/weevils.caddy and its import line from /etc/caddy/Caddyfile by hand."
FR_un_caddy_sudo="retirer le site HTTPS demande sudo : enlève à la main /etc/caddy/weevils.caddy et sa ligne import dans /etc/caddy/Caddyfile."
EN_un_purged="settings, access code and data deleted"
FR_un_purged="réglages, code d'accès et données supprimés"
EN_un_kept="kept (--purge deletes them): your settings and access code in ~/.config/weevils, data in ~/.local/share/weevils"
FR_un_kept="gardés (--purge les supprime) : tes réglages et ton code d'accès dans ~/.config/weevils, les données dans ~/.local/share/weevils"
EN_un_clone="the code stays in"
FR_un_clone="le code reste dans"
EN_un_tmux="agent sessions still running in tmux are left alone (wv ls)."
FR_un_tmux="les sessions d'agents encore ouvertes dans tmux ne sont pas touchées (wv ls)."
EN_un_done="weevils is removed"
FR_un_done="weevils est désinstallé"
EN_aborted="nothing changed."
FR_aborted="rien n'a changé."

# The newcomer's words (a line pasted from the app or the setup page): plain steps, no settings names, no package
# manager jargon. What the background service setup prints goes to ~/.cache/weevils/service.log.
EN_sudo_ask="Linux may ask for your password once now for installation and the options you selected."
EN_ts_missing="Tailscale needs to be running and signed in. For the weevils relay, install without a Tailscale option."
FR_ts_missing="Tailscale doit être connecté. Pour utiliser le relais weevils, installe sans option Tailscale."
EN_ts_operator="This Linux account will manage Tailscale on this computer:"
FR_ts_operator="Ce compte Linux va gérer Tailscale sur cet ordinateur :"
EN_ts_replace="Replace the existing Tailscale operator"
FR_ts_replace="Remplacer le compte qui gère Tailscale"
EN_ts_declined="The change of Tailscale operator was not confirmed."
FR_ts_declined="Le changement de compte Tailscale n’a pas été confirmé."
EN_ts_failed="Could not verify a free Tailscale route. Check Tailscale permissions and available ports."
FR_ts_failed="Impossible de vérifier une adresse Tailscale libre. Vérifie les autorisations et les ports disponibles."
FR_sudo_ask="Linux peut te demander ton mot de passe une fois maintenant pour l’installation et les options choisies."
EN_in_dir="weevils is in"
FR_in_dir="weevils est rangé dans"
EN_deps_done="everything it needs is in place"
FR_deps_done="tout ce qu'il lui faut est là"
EN_app_built="the app is built"
FR_app_built="l'app est prête"
EN_svc_systemd="weevils runs in the background and starts again with this machine"
FR_svc_systemd="weevils tourne en fond et redémarre tout seul avec la machine"
EN_svc_launchd="weevils runs in the background and starts again each time you log in"
FR_svc_launchd="weevils tourne en fond et redémarre à chaque ouverture de session"
EN_svc_bg="weevils runs in the background"
FR_svc_bg="weevils tourne en fond"
EN_linger_ask="so weevils keeps running when you log out, sudo may ask for your password once."
FR_linger_ask="pour que weevils continue quand tu fermes ta session, sudo va peut-être te demander ton mot de passe, une fois."
EN_answers="weevils answers"
FR_answers="weevils répond"
EN_fail_calm="Nothing is broken: once that's sorted, run the same line again, it picks up where it stopped."
FR_fail_calm="Rien de cassé : une fois réglé, relance la même ligne, elle reprend où elle en était."
EN_fail_log="The details are in"
FR_fail_log="Le détail est dans"

EN_mac_root="on macOS, run the installer as your own user, without sudo: Homebrew refuses to run as root."
FR_mac_root="sur macOS, lance l'installation avec ton utilisateur, sans sudo : Homebrew refuse de tourner en root."
EN_mac_domain="--domain is not available on macOS (it sets up Caddy on a server). Use --url with something that already serves HTTPS to this Mac (Tailscale serve, your own reverse proxy), or --lan."
FR_mac_domain="--domain n'existe pas sur macOS (il installe Caddy sur un serveur). Utilise --url avec ce qui sert déjà du HTTPS vers ce Mac (Tailscale serve, ton propre reverse proxy), ou --lan."
EN_no_brew="Homebrew is missing: weevils uses it to install tmux and jq on a Mac."
FR_no_brew="Homebrew manque : weevils s'en sert pour installer tmux et jq sur un Mac."
EN_ask_brew="Install Homebrew now (its official installer; it asks for your Mac password)?"
FR_ask_brew="Installer Homebrew maintenant (son installateur officiel ; il demande le mot de passe du Mac) ?"
EN_brew_hint="install Homebrew first (https://brew.sh), then run this again:"
FR_brew_hint="installe d'abord Homebrew (https://brew.sh), puis relance :"
EN_brew_failed="Homebrew did not install (it needs an administrator account on this Mac)."
FR_brew_failed="Homebrew ne s'est pas installé (il faut un compte administrateur sur ce Mac)."
EN_xcode_accept="Xcode's license was never accepted on this Mac, and git needs it: accepting it for you."
FR_xcode_accept="la licence de Xcode n'a jamais été acceptée sur ce Mac, et git en a besoin : je l'accepte pour toi."
EN_dev_pw="git can't run on this Mac yet: Apple's developer tools need a quick fix. weevils makes it for you: type your Mac password once (nothing shows while you type)."
FR_dev_pw="git ne peut pas encore tourner sur ce Mac : les outils de développement d'Apple ont besoin d'un petit réglage. weevils s'en charge : tape une fois le mot de passe du Mac (rien ne s'affiche quand tu tapes)."
EN_dev_clt="Apple's developer tools point to an Xcode that can't run here: switching them to the Command Line Tools."
FR_dev_clt="les outils de développement d'Apple pointent vers un Xcode qui ne peut pas tourner ici : je passe aux Command Line Tools."
EN_clt_install="installing Apple's Command Line Tools (git comes with them; this can take several minutes)."
FR_clt_install="j'installe les Command Line Tools d'Apple (git vient avec ; ça peut prendre plusieurs minutes)."
EN_xcode_fix="git can't run on this Mac yet: Xcode's license was never accepted. Run this once in the Terminal app (it asks for your Mac password), then run the same line again: sudo xcodebuild -license accept"
FR_xcode_fix="git ne peut pas encore tourner sur ce Mac : la licence de Xcode n'a jamais été acceptée. Lance ceci une fois dans l'app Terminal (il demande le mot de passe du Mac), puis relance la même ligne : sudo xcodebuild -license accept"
EN_dev_fix="git can't run on this Mac yet: Apple's developer tools point to an Xcode that can't run. Run this once in the Terminal app: xcode-select --install, and once Apple's installer is done: sudo xcode-select --switch /Library/Developer/CommandLineTools (it asks for your Mac password). Then run the same line again."
FR_dev_fix="git ne peut pas encore tourner sur ce Mac : les outils de développement d'Apple pointent vers un Xcode qui ne peut pas tourner. Lance ceci une fois dans l'app Terminal : xcode-select --install, puis, une fois l'installateur d'Apple fini : sudo xcode-select --switch /Library/Developer/CommandLineTools (il demande le mot de passe du Mac). Relance ensuite la même ligne."
EN_mac_intel_slow="on an Intel Mac, this first install takes an hour or more: Homebrew builds tmux and its build tools from source there. You can leave it running; it finishes by itself."
FR_mac_intel_slow="sur un Mac Intel, cette première installation prend une heure ou plus : Homebrew y compile tmux et ses outils de compilation. Tu peux la laisser tourner, elle finit toute seule."
EN_mac_intel="Homebrew no longer installs on Intel Macs, and some tools weevils needs are missing here. Install them with MacPorts (https://www.macports.org) or an existing Homebrew (git and python3 also come with Apple's developer tools: xcode-select --install), then run me again. Missing:"
FR_mac_intel="Homebrew ne s'installe plus sur les Mac Intel, et il manque ici des outils dont weevils a besoin. Installe-les avec MacPorts (https://www.macports.org) ou un Homebrew déjà présent (git et python3 viennent aussi avec les outils de développement d'Apple : xcode-select --install), puis relance-moi. Il manque :"
EN_mac_bg="no desktop session on this Mac (installed over SSH?): weevils runs in the background until the next restart. Log in on the Mac's screen and run this installer again: launchd then starts it at every login."
FR_mac_bg="pas de session ouverte sur l'écran de ce Mac (installation par SSH ?) : weevils tourne en arrière-plan jusqu'au prochain redémarrage. Ouvre une session sur le Mac et relance cette installation : launchd le démarrera alors à chaque ouverture de session."
EN_mac_awake="on a Mac, weevils runs while your session is open; it keeps the Mac awake while an agent works and the Mac is plugged in. A closed laptop lid still puts it to sleep."
FR_mac_awake="sur un Mac, weevils tourne tant que ta session est ouverte ; il garde le Mac éveillé tant qu'un agent travaille et qu'il est branché. Un portable au capot fermé s'endort quand même."

# ---------------------------------------------------------------- options

TS_ROUTE='' TS_URL=''
JOIN=${WEEVILS_JOIN:-0}
FLEET_JOIN=${WEEVILS_JOIN_FLEET:-0}
YES=0 NAME='' LANG_OPT='' DOMAIN='' URL_OPT='' PORT='' DIR='' SECONDARY='' MACHINE='' NO_UPDATE=${WEEVILS_NO_UPDATE:-0}
LAN=0 UNINSTALL=0 PURGE=0 AGENT=0 ASK_PERMS='' NO_AUTO_UPDATE=0 NO_LINK=0 FRESH_CONF=0
# WEEVILS_LINK=off: no address of its own for the phone, like --no-link (the server reads the same setting).
case "${WEEVILS_LINK:-}" in [Oo][Ff][Ff]) NO_LINK=1 ;; esac
while [ $# -gt 0 ]; do
  case "$1" in
    -y | --yes) YES=1 ;;
    --agent) AGENT=1 YES=1 ;;
    --url) URL_OPT=${2:?--url}; shift ;;
    --name) NAME=${2:?--name}; shift ;;
    --lang) LANG_OPT=${2:?--lang}; shift ;;
    --domain) DOMAIN=${2:?--domain}; shift ;;
    --port) PORT=${2:?--port}; shift ;;
    --dir) DIR=${2:?--dir}; shift ;;
    --secondary) SECONDARY=${2:?--secondary}; shift ;;
    --machine) MACHINE=${2:?--machine}; shift ;;
    --no-update) NO_UPDATE=1 ;;
    --ask-permissions) ASK_PERMS=1 ;;
    --no-ask-permissions) ASK_PERMS=0 ;;
    --no-auto-update) NO_AUTO_UPDATE=1 ;;
    --lan) LAN=1 ;;
    --tailscale | --funnel)
      [ -z "$TS_ROUTE" ] || BAD=1
      if [ "$1" = --funnel ]; then TS_ROUTE=funnel; else TS_ROUTE=serve; fi ;;
    --no-link) NO_LINK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --purge) PURGE=1 ;;
    -h | --help) sed -n 2,11p "${SELF:-/dev/null}" 2>/dev/null | sed 's/^# \{0,1\}//'; HELP=1 ;;
    *) echo "unknown option: $1" >&2; BAD=1 ;;
  esac
  shift
done
# A re-run on a machine that joined another one (by hand, or weevils-update after each new version) keeps it what it
# is: a secondary machine, its main machine, and its tunnel port there (the only one its key may open). Without this, a
# re-run made it a main machine of its own and took its tunnel down: it never showed up on the main machine again.
if [ "${FLEET_JOIN:-0}" != 1 ] && [ -z "$SECONDARY" ] && [ "$UNINSTALL" = 0 ] && [ -f "$HOME/.config/weevils/service.conf" ]; then
  # shellcheck disable=SC1091
  _svc=$( . "$HOME/.config/weevils/service.conf" 2>/dev/null; printf '%s\n%s\n%s' "${WEEVILS_ROLE:-}" "${WEEVILS_MAIN_HOST:-}" "${WEEVILS_TUNNEL_PORT:-}") || _svc=''
  if [ "$(printf '%s\n' "$_svc" | sed -n 1p)" = secondary ] && [ -n "$(printf '%s\n' "$_svc" | sed -n 2p)" ]; then
    SECONDARY=$(printf '%s\n' "$_svc" | sed -n 2p)
    _tp=$(printf '%s\n' "$_svc" | sed -n 3p)
    [ -n "${WEEVILS_TUNNEL_PORT:-}" ] || ! [[ "$_tp" =~ ^[0-9]+$ ]] || export WEEVILS_TUNNEL_PORT=$_tp
  fi
  unset _svc _tp
fi
# A machine that joined and lost its role before that fix (its first update re-ran this without --secondary: a main
# machine of its own, no tunnel): what join.sh wrote is still there, its key and the main machine's alias in
# ~/.ssh/config. When the main machine still lets that key in, it is a secondary machine again, on that alias; its
# tunnel port comes back from the main machine (server/install.sh asks it). A key the main machine no longer accepts, an
# alias that is not join.sh's, or no answer: nothing changes. --uninstall: nothing either.
if [ "${FLEET_JOIN:-0}" != 1 ] && [ -z "$SECONDARY" ] && [ "$UNINSTALL" = 0 ] && [ -f "$HOME/.ssh/weevils_ed25519" ] && [ -f "$HOME/.ssh/config" ] && command -v ssh >/dev/null 2>&1; then
  _alias=$(awk '/^# weevils \(join\.sh\): the main machine$/ { getline; if ($1 == "Host") print $2 }' "$HOME/.ssh/config" 2>/dev/null | tail -1)
  if [[ "$_alias" =~ ^weevils-[a-z0-9-]+$ ]] &&
    ssh -o BatchMode=yes -o ConnectTimeout=10 "$_alias" true </dev/null >/dev/null 2>&1; then
    SECONDARY=$_alias
  fi
  unset _alias
fi

# Values checked before anything runs. A domain may come as a URL: only the host is kept.
DOMAIN=${DOMAIN#http://}; DOMAIN=${DOMAIN#https://}; DOMAIN=${DOMAIN%%/*}
BAD_VAL=''
case "$LANG_OPT" in '' | en | fr) ;; *) BAD_VAL="--lang $LANG_OPT (en, fr)" ;; esac
case "$PORT" in '') ;; *[!0-9]*) BAD_VAL="--port $PORT" ;; *) [ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || BAD_VAL="--port $PORT" ;; esac
[ -z "$DOMAIN" ] || [[ "$DOMAIN" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || BAD_VAL="--domain $DOMAIN"
[[ "$SECONDARY" != -* ]] || BAD_VAL="--secondary $SECONDARY"
[ "$PURGE" = 0 ] || [ "$UNINSTALL" = 1 ] || BAD_VAL="--purge (only with --uninstall)"
[ "$LAN" = 0 ] || [ -z "$DOMAIN" ] || BAD_VAL="--lan with --domain (pick one)"
# --url: the address the phone opens when something else already serves HTTPS in front of this machine (tailscale
# serve, a reverse proxy of your own). weevilsd stays on 127.0.0.1; only WEEVILS_PUBLIC_URL is set.
URL_OPT=${URL_OPT%/}
[ -z "$URL_OPT" ] || [[ "$URL_OPT" =~ ^https?://[A-Za-z0-9.:-]+(/[^[:space:]]*)?$ ]] || BAD_VAL="--url $URL_OPT (http(s)://host)"
[ -z "$URL_OPT" ] || { [ -z "$DOMAIN" ] && [ "$LAN" = 0 ]; } || BAD_VAL="--url with --domain or --lan (pick one)"

if [ -n "$TS_ROUTE" ]; then
  [ -z "$URL_OPT$DOMAIN$SECONDARY" ] && [ "$LAN$NO_LINK$FLEET_JOIN$UNINSTALL" = 0000 ] || BAD=1
fi

# Run by an AI agent (Claude Code sets CLAUDECODE=1, Codex its CODEX_* variables; CODEX_HOME is a user setting, not a
# sign) with no terminal on stdin and stdout: same as --agent. The user asked their agent to install weevils, so that
# request is the consent --yes stands for: without it every "install?" would be a silent no and the install would
# fail. It stays safe: sudo is only used when it needs no password (sudo -n, see check_system), never a prompt that
# would hang; otherwise the script stops and says what needs root. A human in a terminal is never affected (tty).
AGENT_NAME=''
if [ "${CLAUDECODE:-}" = 1 ]; then AGENT_NAME=claude
else for v in $(compgen -e); do case "$v" in CODEX_HOME) ;; CODEX_*) AGENT_NAME=codex ;; esac; done; fi
if [ "$AGENT" = 0 ] && [ -n "$AGENT_NAME" ] && [ ! -t 0 ] && [ ! -t 1 ]; then AGENT=1 YES=1; fi

# Language: --lang, else the one already in your settings (a re-run speaks like the first run), else the locale.
# The locale only picks the installer's own words: the app's language (WEEVILS_LANG) is --lang, else English.
# Always ~/.config/weevils (not XDG_CONFIG_HOME): the server and the systemd unit read it there.
CONF_DIR=$HOME/.config/weevils
CONF_FILE=$CONF_DIR/env
if [ -n "$LANG_OPT" ]; then L=$LANG_OPT
else
  L=$(sed -n "s/^[[:space:]]*WEEVILS_LANG[[:space:]]*=[[:space:]]*[\"']\{0,1\}\([a-z]*\).*/\1/p" "$CONF_FILE" 2>/dev/null | head -1 || true)
  [ -n "$L" ] || case "${LC_ALL:-${LANG:-}}" in fr*) L=fr ;; *) L=en ;; esac
fi
[ "$L" = fr ] || L=en
t() { local k=EN_$1; [ "$L" != fr ] || k=FR_$1; printf '%s' "${!k}"; }

# ---------------------------------------------------------------- output

if [ -t 1 ] && [ "$AGENT" = 0 ]; then B=$'\e[1m' D=$'\e[2m' R=$'\e[0m' Y=$'\e[30;43m' G=$'\e[32m' O=$'\e[33m' E=$'\e[31m' M=$'\e[35m'
else B='' D='' R='' Y='' G='' O='' E='' M=''; fi
CUR_STEP=''
step() { CUR_STEP=$1; printf '\n%s %s %s\n' "$Y$B" "$1" "$R"; }
ok() { printf '  %s✓%s %s\n' "$G" "$R" "$*"; }
info() { printf '  %s·%s %s\n' "$D" "$R" "$*"; }
warn() { printf '  %s!%s %s\n' "$O$B" "$R" "$*"; }
# A failure is said once, plainly: one sentence on what failed (FAIL_WHY), the one command that fixes it (FAIL_FIX) on
# a line of its own, never a package manager's raw output. It also goes to the file join.sh gave (WEEVILS_FAIL_FILE:
# line 1 the sentence, line 2 the command), which tells the main weevils, and to an agent's summary.
FAIL_WHY='' FAIL_FIX='' FAIL_AT='' FAIL_DONE=0
fail_report() {
  [ "$FAIL_DONE" = 0 ] || return 0
  FAIL_DONE=1
  # Said calmly: what paused, what sorts it out, and that running the line again picks up where it stopped (the
  # installer is idempotent). join.sh says its own next step (a new line from weevboss).
  printf '\n  %s! %s%s\n' "$O$B" "$FAIL_WHY" "$R" >&2
  [ -z "$FAIL_FIX" ] || printf '\n  %s\n\n      %s%s%s\n' "$(t fix_it)" "$B" "$FAIL_FIX" "$R" >&2
  [ "$AGENT" = 1 ] || [ -n "${WEEVILS_FAIL_FILE:-}" ] || printf '\n  %s\n' "$(t fail_calm)" >&2
  printf '\n' >&2
  [ -z "${WEEVILS_FAIL_FILE:-}" ] || printf '%s\n%s\n' "$FAIL_WHY" "$FAIL_FIX" >"$WEEVILS_FAIL_FILE" 2>/dev/null || true
  summary failed "$FAIL_WHY${FAIL_FIX:+ $(t fix_it) $FAIL_FIX}"
}
# fail_step <exit code> — the sentence for a step that stopped on its own: for an agent, the step and the command; for
# a person, the step in plain words, the command kept in ~/.cache/weevils/step.log.
fail_step() {
  local at=${FAIL_AT:-exit code $1}
  if [ "$AGENT" = 1 ]; then printf '%s %s%s' "$(t step_failed)" "${CUR_STEP:+$CUR_STEP — }" "$at"; return 0; fi
  mkdir -p "$HOME/.cache/weevils" && printf '%s\n' "$at" >>"$HOME/.cache/weevils/step.log" 2>/dev/null || true
  printf '%s %s. %s ~/.cache/weevils/step.log.' "$(t step_failed)" "${CUR_STEP:-?}" "$(t fail_log)"
}
die() { FAIL_WHY="$*" FAIL_FIX=''; fail_report; exit 1; }
# pretty <path> — a path as a person reads it: ~/weevils, not /home/someone/weevils.
pretty() { case "$1" in "$HOME") printf '~' ;; "$HOME"/*) printf '~/%s' "${1#"$HOME"/}" ;; *) printf '%s' "$1" ;; esac; }
star() { printf '  %s★ %s%s\n' "$M$B" "$*" "$R"; }
# tn key n — a message with its {n} replaced by a number.
tn() { local m; m=$(t "$1"); printf '%s' "${m//\{n\}/$2}"; }

# The summary an agent parses (--agent only): key=value lines between two fixed markers, printed once, last.
# kv key value adds a line; summary status [error] prints the block (status: ok, failed, needs_sudo).
SUMMARY_BODY=''
SUMMARY_DONE=0
kv() { SUMMARY_BODY+="$1=$(printf '%s' "$2" | tr '\n' ' ')"$'\n'; }
summary() {
  [ "$AGENT" = 1 ] && [ "$SUMMARY_DONE" = 0 ] || return 0
  SUMMARY_DONE=1
  printf '\n--- weevils summary ---\nstatus=%s\n' "$1"
  [ -z "${2:-}" ] || printf 'error=%s\n' "$(printf '%s' "$2" | tr '\n' ' ')"
  printf '%slang=%s\nagent=%s\n--- end ---\n' "$SUMMARY_BODY" "$L" "$AGENT_NAME"
}

# Questions go through the terminal even when the script comes from curl | bash.
TTY=0
if [ "$YES" = 0 ] && { : </dev/tty; } 2>/dev/null; then TTY=1; fi
confirm() { # confirm "question" → 0 = yes. Without a terminal (and without --yes) nobody can say yes: it is a no.
  [ "$YES" = 0 ] || return 0
  [ "$TTY" = 1 ] || { info "$1 — $(t no_tty_no)"; return 1; }
  local a; printf '  %s?%s %s [%s] ' "$M$B" "$R" "$1" "$(t yes)" >/dev/tty; read -r a </dev/tty || a=''
  case "$a" in '' | y* | Y* | o* | O*) return 0 ;; *) return 1 ;; esac
}

# ---------------------------------------------------------------- system

SUDO=''
WEB_BUSY=''
SUDO_PW=0
PM=''
IS_WSL=0
APT_UPDATED=0
# An existing config file (a Caddyfile already there…) is always kept, never asked about.
# A security update or the capture browser may already be installing libraries.
APT_KEEP='-o DPkg::Lock::Timeout=180 -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold'
# quiet cmd… — runs a noisy command out of sight. When it fails its output goes to ~/.cache/weevils/step.log and the
# command is noted (QUIET_CMD), for the plain sentence the installer ends on if that stops it.
QUIET_CMD=''
quiet() {
  local log; log=$(mktemp)
  if "$@" >"$log" 2>&1; then rm -f "$log"; else
    local rc=$?
    QUIET_CMD="$*"
    mkdir -p "$HOME/.cache/weevils" && mv -f "$log" "$HOME/.cache/weevils/step.log" 2>/dev/null || rm -f "$log"
    return "$rc"
  fi
}
# Small stand-ins for GNU tools macOS does not have.
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
# limit <seconds> cmd… — runs cmd, gives up after that many seconds (timeout, else perl's alarm, kept across exec).
limit() {
  local n=$1; shift
  if command -v timeout >/dev/null; then timeout "$n" "$@"
  elif command -v perl >/dev/null; then perl -e 'alarm shift; exec @ARGV or exit 127' "$n" "$@"
  else "$@"; fi
}
# A relay uses only an outbound connection. Only an explicit route on this machine
# can grant Tailscale control, never a join invitation or a background update.
TS_BIN=tailscale
ts_cli() { TAILSCALE_BE_CLI=1 limit 20 "$TS_BIN" "$@" </dev/null; }
ts_operator() {
  ts_cli debug prefs 2>/dev/null | sed -n 's/.*"OperatorUser"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p'
}

# Authorize once, before installing packages. Everything after this runs without
# interaction, even when a long build outlives the sudo timestamp.
prepare_access() {
  local required=$1 user operator='' need_ts=0 linger=0
  if [ -n "$TS_ROUTE" ]; then
    if [ "$OS" = Darwin ] && ! command -v tailscale >/dev/null; then TS_BIN=/Applications/Tailscale.app/Contents/MacOS/Tailscale; fi
    command -v "$TS_BIN" >/dev/null && ts_cli status --json >/dev/null 2>&1 || die "$(t ts_missing)"
  fi
  [ "$OS" = Linux ] && [ "$(id -u)" != 0 ] || return 0
  user=$(id -un)
  if [ -n "$TS_ROUTE" ]; then
    operator=$(ts_operator) || die "$(t ts_missing)"
    if [ "$operator" != "$user" ]; then
      need_ts=1
      info "$(t ts_operator) $user"
      if [ -n "$operator" ]; then
        [ "$TTY" = 1 ] && [ "$AGENT" = 0 ] && confirm "$(t ts_replace) $operator" || die "$(t ts_declined)"
      fi
    fi
  fi
  if [ -d /run/systemd/system ] && command -v loginctl >/dev/null &&
    ! loginctl show-user "$user" -p Linger 2>/dev/null | grep -qx 'Linger=yes'; then linger=1; fi
  if [ "$SUDO" = sudo ]; then
    if sudo -n true 2>/dev/null; then SUDO='sudo -n'
    elif [ "$required" = 1 ] || [ "$need_ts" = 1 ] || [ "$linger" = 1 ] || [ -n "$DOMAIN" ]; then
      info "$(t sudo_ask)"
      if [ "$AGENT" = 0 ] && [ "${WEEVILS_JOIN_AUTHORIZED:-0}" != 1 ] && { : </dev/tty; } 2>/dev/null && sudo -v </dev/tty; then
        SUDO='sudo -n'
      else SUDO=none SUDO_PW=1; fi
    else SUDO=none SUDO_PW=1; fi
  fi
  if [ "$need_ts" = 1 ]; then
    [ "$SUDO" != none ] || no_root Tailscale
    $SUDO tailscale set --operator="$user" </dev/null && [ "$(ts_operator)" = "$user" ] || die "$(t ts_declined)"
  fi
  if [ "$linger" = 1 ] && [ "$SUDO" != none ]; then
    $SUDO loginctl --no-ask-password enable-linger "$user" 2>/dev/null || true
  fi
}

# Keep the existing HTTPS listeners intact. Never change private Serve into
# public Funnel (or reuse a public listener for a private request).
ts_route() {
  local dns state n slot target="http://127.0.0.1:$1" public=false
  TS_URL=''
  dns=$(ts_cli status --json | jq -er 'select(.BackendState=="Running") | .Self.DNSName | strings | rtrimstr(".")') || die "$(t ts_missing)"
  [[ "$dns" =~ ^[a-zA-Z0-9.-]+\.ts\.net$ ]] || die "$(t ts_missing)"
  [ "$TS_ROUTE" != funnel ] || public=true
  state=$(ts_cli serve status --json) || die "$(t ts_failed)"
  for n in 443 8443 10000; do
    slot="$dns:$n"
    if jq -e --arg s "$slot" --arg t "$target" --argjson public "$public" '
      .Web[$s].Handlers["/"].Proxy == $t and ((.AllowFunnel[$s] // false) == $public)' <<<"$state" >/dev/null; then
      TS_URL="https://$slot"; break
    fi
  done
  if [ -z "$TS_URL" ]; then
    for n in 443 8443 10000; do
      slot="$dns:$n"
      jq -e --arg n "$n" --arg s "$slot" '
        type=="object" and (.TCP[$n]==null) and (.Web[$s]==null) and (.AllowFunnel[$s]==null)' <<<"$state" >/dev/null || continue
      ts_cli "$TS_ROUTE" --bg --yes --https "$n" "$target" || die "$(t ts_failed)"
      ts_cli serve status --json | jq -e --arg s "$slot" --arg t "$target" --argjson public "$public" '
        .Web[$s].Handlers["/"].Proxy == $t and ((.AllowFunnel[$s] // false) == $public)' >/dev/null || die "$(t ts_failed)"
      TS_URL="https://$slot"; break
    done
  fi
  [ -n "$TS_URL" ] || die "$(t ts_failed)"
  TS_URL=${TS_URL%:443}
}

# Homebrew: in the PATH, or where it lives on Apple Silicon and on Intel. Agents and services often start without it.
brew_bin() {
  local b
  for b in "$(command -v brew 2>/dev/null || true)" /opt/homebrew/bin/brew /usr/local/bin/brew; do
    [ -n "$b" ] && [ -x "$b" ] && { printf '%s' "$b"; return 0; }
  done
  return 1
}
# On a Mac without the Command Line Tools, /usr/bin/git and /usr/bin/python3 are stubs that open a dialog and fail;
# with them (or Xcode) they must still run: an Xcode whose license was never accepted makes them refuse.
have() {
  local p; p=$(command -v "$1" 2>/dev/null) || return 1
  [ "$OS" = Darwin ] || return 0
  case "$p" in /usr/bin/git | /usr/bin/python3) xcode-select -p >/dev/null 2>&1 && "$p" --version >/dev/null 2>&1 ;; esac
}
# Apple's developer tools: /usr/bin/git, clang and python3 run them from the folder xcode-select points to.
# dev_state: none (no folder: those commands are stubs that open a dialog, never run them), ok, license (an Xcode app
# whose license was never accepted), broken (a folder that can't run them: an Xcode moved, deleted or half installed,
# or any other refusal). Homebrew's installer gets by with the real git inside that folder, never /usr/bin/git: it
# installs fine there, and then git, weevils and its agents can't run.
CLT=/Library/Developer/CommandLineTools
dev_state() {
  local p out
  p=$(xcode-select -p 2>/dev/null) || { echo none; return; }
  out=$(xcrun git --version 2>&1) && { echo ok; return; }
  case "$p:$out" in *.app/Contents/Developer:*license*) echo license ;; *) echo broken ;; esac
}
# Apple's Command Line Tools without a dialog, the way Homebrew's installer brings them (sudo already allowed).
clt_install() {
  local ph=/tmp/.com.apple.dt.CommandLineTools.installondemand.in-progress label
  sudo -n touch "$ph" 2>/dev/null || return 0
  label=$(softwareupdate -l 2>/dev/null | grep -B 1 -E 'Command Line Tools' | awk -F'*' '/^ *\*/ {print $2}' | sed -e 's/^ *Label: //' -e 's/^ *//' | tail -n1 || true)
  [ -z "$label" ] || quiet sudo -n softwareupdate -i "$label" || true
  sudo -n rm -f "$ph" 2>/dev/null || true
}
# Makes them run, before anything runs git or Homebrew (root once: sudo without a password, or the person's password
# typed in a terminal; an agent without sudo gets needs_sudo, like Homebrew). An Xcode app gets its license accepted;
# anything else, or when that was not enough, the folder becomes the Command Line Tools, installed first when missing.
# Still not running: stops with the command(s) to run.
mac_devtools() {
  local st; st=$(dev_state)
  [ "$st" = license ] || [ "$st" = broken ] || return 0
  if sudo -n true 2>/dev/null; then :
  elif [ "$AGENT" = 1 ]; then no_root "Apple developer tools"
  elif { : </dev/tty; } 2>/dev/null; then info "$(t dev_pw)"; sudo -v </dev/tty || true
  fi
  if sudo -n true 2>/dev/null; then
    if [ "$st" = license ]; then
      info "$(t xcode_accept)"
      quiet sudo -n xcodebuild -license accept || true
      st=$(dev_state)
    fi
    if [ "$st" != ok ]; then
      info "$(t dev_clt)"
      if ! quiet sudo -n xcode-select --switch "$CLT"; then
        info "$(t clt_install)"
        clt_install
        quiet sudo -n xcode-select --switch "$CLT" || true
      fi
      st=$(dev_state)
    fi
  fi
  [ "$st" != ok ] || return 0
  [ "$st" != license ] || die "$(t xcode_fix)"
  die "$(t dev_fix)"
}
# Homebrew's official installer. In a terminal it asks for the Mac password itself; run by an agent it needs sudo
# without a password (otherwise: needs_sudo, and the person runs the same install once in a terminal).
install_brew() {
  warn "$(t no_brew)"
  [ "$SUDO_PW" = 0 ] || no_root Homebrew
  confirm "$(t ask_brew)" || die "$(t brew_hint) $(retry_cmd)"
  local hb rc=0; hb=$(mktemp)
  curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$hb"
  info "$(t installing) Homebrew"
  if [ "$TTY" = 1 ]; then /bin/bash "$hb" </dev/tty || rc=$?
  else
    # --yes from a terminal: the password once, here, then Homebrew's installer runs without questions.
    if [ "$AGENT" = 0 ] && ! sudo -n true 2>/dev/null && { : </dev/tty; } 2>/dev/null; then sudo -v </dev/tty || true; fi
    quiet env NONINTERACTIVE=1 /bin/bash "$hb" </dev/null || rc=$?
  fi
  rm -f "$hb"
  [ "$rc" = 0 ] && brew_bin >/dev/null || die "$(t brew_failed) $(t brew_hint) $(retry_cmd)"
}
# Only the packages asked for, never an upgrade of the whole system: a package the person holds back, a build from
# another repository or a pinned kernel would stop it, and upgrading someone's system is not the installer's call.
# apt-get install, dnf install, zypper install and apk add bring only those packages and what they depend on; Homebrew
# leaves the person's other formulae as they are (no dependents' upgrade, no cleanup). A failure sets FAIL_WHY
# and FAIL_FIX (the packages still missing, the command that installs them) and returns 1; the output stays in
# ~/.cache/weevils/packages.log.
pkg_install() { # pkg_install pkg… (names for the detected package manager)
  info "$(t installing) $*"
  local log rc=0 sp=''
  [ -z "$SUDO" ] || [ "$(id -u)" = 0 ] || sp='sudo '
  log=$(mktemp)
  case "$PM" in
    # Never as root, never a question, no cleanup of the person's other formulas.
    brew) env NONINTERACTIVE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK=1 HOMEBREW_NO_ENV_HINTS=1 \
      brew install "$@" >"$log" 2>&1 || rc=$? ;;
    apt)
      # One broken third-party source makes apt-get update fail while the distribution's own still answer.
      if [ "$APT_UPDATED" = 0 ]; then $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -qq >"$log" 2>&1 || true; APT_UPDATED=1; fi
      $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq $APT_KEEP --no-install-recommends "$@" >"$log" 2>&1 || rc=$? ;;
    dnf) $SUDO dnf install -y -q "$@" >"$log" 2>&1 || rc=$? ;;
    zypper) $SUDO zypper --non-interactive --quiet install --no-recommends "$@" >"$log" 2>&1 || rc=$? ;;
    apk)
      # A container's apk has no index until 'apk update' (which only reads the index, upgrades nothing).
      $SUDO apk add --quiet "$@" >"$log" 2>&1 || rc=$?
      if [ "$rc" != 0 ] && grep -qiE 'unable to select packages|no such package|temporary error' "$log"; then
        rc=0; { $SUDO apk update --quiet && $SUDO apk add --quiet "$@"; } >"$log" 2>&1 || rc=$?
      fi ;;
    pacman)
      # -S alone, never -Syu. Only when the local database is too old for the mirrors (a 404, a package it does not
      # know) is it refreshed, once, for these packages only.
      $SUDO pacman -S --noconfirm --needed "$@" >"$log" 2>&1 || rc=$?
      if [ "$rc" != 0 ] && grep -qiE 'failed retrieving file|404|target not found|failed to synchronize' "$log"; then
        rc=0; $SUDO pacman -Sy --noconfirm --needed "$@" >"$log" 2>&1 || rc=$?
      fi ;;
  esac
  if [ "$rc" = 0 ]; then rm -f "$log"; return 0; fi
  mkdir -p "$HOME/.cache/weevils" && mv -f "$log" "$HOME/.cache/weevils/packages.log" 2>/dev/null || rm -f "$log"
  local p miss=()
  for p in "$@"; do pkg_has "$p" || miss+=("$p"); done
  [ ${#miss[@]} -gt 0 ] || miss=("$@")
  FAIL_WHY="$(t pm_failed) ${miss[*]}."
  case "$PM" in
    brew) FAIL_FIX="brew install ${miss[*]}" ;;
    apt) FAIL_FIX="${sp}apt-get install -y ${miss[*]}" ;;
    dnf) FAIL_FIX="${sp}dnf install -y ${miss[*]}" ;;
    pacman) FAIL_FIX="${sp}pacman -S --needed ${miss[*]}" ;;
    zypper) FAIL_FIX="${sp}zypper install ${miss[*]}" ;;
    apk) FAIL_FIX="${sp}apk add ${miss[*]}" ;;
  esac
  return 1
}
# pkg_has pkg — that package (or one that provides it) is installed.
pkg_has() {
  case "$PM" in
    brew) brew list --versions "$1" >/dev/null 2>&1 ;;
    apt) [ "$(dpkg-query -W -f='${Status}' "$1" 2>/dev/null)" = 'install ok installed' ] ;;
    dnf) rpm -q --whatprovides "$1" >/dev/null 2>&1 ;;
    pacman) pacman -T "$1" >/dev/null 2>&1 ;;
    zypper) rpm -q --whatprovides "$1" >/dev/null 2>&1 ;;
    apk) apk info -e "$1" >/dev/null 2>&1 ;;
    *) return 1 ;;
  esac
}

# Node.js for weevils: an official build of nodejs.org, a version pinned here with the SHA-256 of each file (from the
# release's SHASUMS256.txt, https://nodejs.org/dist/v22.23.5/): an install gets exactly this build, or none. Like
# Claude Code's own binary, nothing to have installed first. A Mac always runs weevils on it (Homebrew's node changes
# under weevils at each upgrade; its node 26 even stopped starting from weevils' copy, 2026-12-04); a Linux computer
# when it has no node 22.18 or newer. A new pin: the four lines of SHASUMS256.txt for these files, and NODE_PIN.
NODE_PIN=v22.23.5
node_sum() {
  case $1 in
    darwin-arm64) echo e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d ;;
    darwin-x64) echo c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422 ;;
    linux-arm64) echo 8bd3dc69eee8f3f226315a80d7d1d4faccf217a4c8fae500168ac2e38f3bdba3 ;;
    linux-x64) echo c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1 ;;
  esac
}
# node_user [--private]: that build for this user only, unpacked in ~/.local/share/weevils/node (fetched again only
# when another version is there). Its commands go in ~/.local/bin; --private (a Mac that has a node of its own) keeps
# them out of the person's shells: only weevils runs it (service.conf names it). No sudo, nothing outside $HOME.
node_user() {
  local os arch plat file want tmp dest=$HOME/.local/share/weevils/node
  case $(uname -s) in Darwin) os=darwin ;; Linux) os=linux ;; *) return 1 ;; esac
  case $(uname -m) in x86_64 | amd64) arch=x64 ;; aarch64 | arm64) arch=arm64 ;; *) return 1 ;; esac
  plat=$os-$arch
  file=node-$NODE_PIN-$plat.tar.gz want=$(node_sum "$plat")
  [ -n "$want" ] || return 1
  if [ "$("$dest/bin/node" -v 2>/dev/null || true)" != "$NODE_PIN" ]; then
    tmp=$(mktemp -d)
    curl -fsSL "${WEEVILS_NODE_DIST:-https://nodejs.org/dist}/$NODE_PIN/$file" -o "$tmp/$file" || { rm -rf "$tmp"; return 1; }
    if [ "$(sha256_of "$tmp/$file")" != "$want" ]; then
      rm -rf "$tmp"; warn "node: checksum mismatch"; return 1
    fi
    rm -rf "$dest.new" && mkdir -p "$dest.new" && tar -xzf "$tmp/$file" -C "$dest.new" --strip-components=1 || { rm -rf "$tmp" "$dest.new"; return 1; }
    rm -rf "$tmp" "$dest" && mv "$dest.new" "$dest"
  fi
  if [ "${1:-}" = --private ]; then
    PATH=$dest/bin:$PATH
  else
    mkdir -p "$HOME/.local/bin"
    local b
    for b in node npm npx corepack; do [ ! -e "$dest/bin/$b" ] || ln -sf "$dest/bin/$b" "$HOME/.local/bin/$b"; done
    # Global npm packages (Codex…) go there too, as the person. (npm finds its node through the PATH.)
    PATH=$dest/bin:$PATH "$dest/bin/npm" config set prefix "$dest" >/dev/null 2>&1 || true
    PATH=$HOME/.local/bin:$PATH
  fi
  export PATH; hash -r
  node_ok
}
sha256_of() { if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }

node_ok() {
  command -v node >/dev/null || return 1
  local v; v=$(node -p 'process.versions.node' 2>/dev/null) || return 1
  local maj=${v%%.*} rest=${v#*.}; local min=${rest%%.*}
  [ "$maj" -gt 22 ] || { [ "$maj" = 22 ] && [ "$min" -ge 18 ]; }
}

# Something needs root and there is no way to get it here. As an agent whose sudo wants a password: say so, and the
# summary gives the same install to run once from a terminal (it asks for the password there). Otherwise: refused.
no_root() { # no_root [what needs it]
  if [ "$SUDO_PW" = 1 ]; then
    printf '  ✗ %s %s\n' "$(t sudo_pw)" "${1:-}" >&2
    kv needs "${1:-}"
    kv retry "$(retry_cmd)"
    summary needs_sudo "$(t sudo_pw) ${1:-}"
    exit 3
  fi
  die "$(t no_sudo)"
}
# The same install for a human in a terminal: this clone's install.sh (or the curl one), same options, no --agent.
retry_cmd() {
  local a out
  if [ -n "$SELF" ] && [ -f "$SELF" ]; then out="cd $(printf '%q' "$(cd "$(dirname "$SELF")" && pwd)") && ./install.sh"
  else out="curl -fsSL https://raw.githubusercontent.com/Sc4rville/weevils/main/install.sh | bash -s --"; fi
  for a in ${ARGS[@]+"${ARGS[@]}"}; do [ "$a" = --agent ] || out+=" $(printf '%q' "$a")"; done
  printf '%s' "$out"
}

check_system() {
  step "$(t s_system)"
  [ "$TTY" = 1 ] || [ "$YES" = 1 ] || info "$(t no_tty)"
  [ "$AGENT" = 0 ] || info "$(t agent_mode)"
  # WSL: its network is not reachable from the phone as is, and the VM stops when idle (said again on the end screen).
  if grep -qi microsoft /proc/version 2>/dev/null; then IS_WSL=1; info "$(t wsl)"; fi
  if [ "$OS" = Darwin ]; then
    [ "$(id -u)" != 0 ] || die "$(t mac_root)"
    [ -z "$DOMAIN" ] || [ -n "$SECONDARY" ] || die "$(t mac_domain)"
  fi
  if [ "$(id -u)" = 0 ]; then warn "$(t root_warn)"
  elif command -v sudo >/dev/null; then
    SUDO=sudo
    # An agent can't type a password, and a prompt would hang: sudo only when it needs none.
    if [ "$AGENT" = 1 ]; then if sudo -n true 2>/dev/null; then SUDO='sudo -n'; else SUDO=none SUDO_PW=1; fi; fi
  else SUDO=none; fi
  # Ports 80 and 443 held by another web server: no Caddy, so --domain is set aside (said once, here).
  if [ -n "$DOMAIN" ] && [ -z "$SECONDARY" ]; then
    WEB_BUSY=$(web_busy)
    if [ -n "$WEB_BUSY" ]; then warn "$WEB_BUSY $(t web_busy)"; DOMAIN=''; fi
  fi
  # --domain sets up Caddy in /etc: without sudo, stop here, before anything is written.
  [ -z "$DOMAIN" ] || [ -n "$SECONDARY" ] || [ "$SUDO" != none ] || no_root caddy
  # Before anything runs Apple's git or Homebrew: both refuse while Apple's developer tools can't run.
  [ "$OS" != Darwin ] || mac_devtools
  if [ "$OS" = Darwin ]; then
    # Homebrew brings what is missing on a Mac, as the person (no sudo); its folder goes first in the PATH for this
    # run. A Mac that already has every tool (MacPorts, nix…) needs no Homebrew. Homebrew's own installer only runs
    # on Apple Silicon now: an Intel Mac without Homebrew must bring the missing tools itself.
    if brew_bin >/dev/null; then eval "$("$(brew_bin)" shellenv)"; PM=brew
    else
      local miss='' m
      # (Node.js is weevils' own, from nodejs.org: never a reason for Homebrew.)
      for m in git curl tmux jq python3; do have "$m" || miss="$miss $m"; done
      [ "$JOIN" != 1 ] || have gh || miss="$miss gh"
      if [ -n "$miss" ]; then
        [ "$(uname -m)" = arm64 ] || die "$(t mac_intel)$miss"
        install_brew
        eval "$("$(brew_bin)" shellenv)"
        PM=brew
      fi
    fi
  elif command -v apt-get >/dev/null; then PM=apt
  elif command -v dnf >/dev/null; then PM=dnf
  elif command -v pacman >/dev/null; then PM=pacman
  elif command -v zypper >/dev/null; then PM=zypper
  elif command -v apk >/dev/null; then PM=apk; fi

  # Commands weevils needs, then the package that brings each one.
  local c need=(git curl tmux jq python3) missing=() pkgs=()
  [ -n "$SECONDARY" ] && need+=(ssh)
  [ "$JOIN" != 1 ] || need+=(gh)
  for c in "${need[@]}"; do have "$c" || missing+=("$c"); done
  # systemd --user needs the user bus (apt); the QR code on the end screen needs qrencode (optional, installed on its
  # own: a failure there stops nothing). Without a terminal nor --yes, nothing optional is installed.
  local extra=() qr=()
  if [ "$PM" = apt ]; then
    [ -d /run/systemd/system ] && ! dpkg -s dbus-user-session >/dev/null 2>&1 && extra+=(dbus-user-session)
    dpkg -s ca-certificates >/dev/null 2>&1 || extra+=(ca-certificates)
  fi
  # weevils-update checks each new version's signature with ssh-keygen (OpenSSH): without it, this weevils would never
  # update (2026-12-07: a server whose git came without OpenSSH). Brought on its own after the required tools, like the
  # QR code's: a failure there never joins the sentence about a required tool (2026-12-07: « jq openssh » when only jq
  # could not install).
  local keygen=()
  if [ -n "$PM" ] && [ "$PM" != brew ] && ! have ssh-keygen && [[ " ${missing[*]-} " != *" ssh "* ]]; then
    case $PM in pacman) keygen=(openssh) ;; dnf | zypper) keygen=(openssh-clients) ;; apk) keygen=(openssh-keygen) ;; *) keygen=(openssh-client) ;; esac
  fi
  if [ -n "$PM" ] && ! command -v qrencode >/dev/null; then
    if [ "$PM" = apk ]; then qr=(libqrencode-tools); else qr=(qrencode); fi
  fi
  [ "$TTY" = 1 ] || [ "$YES" = 1 ] || extra=() qr=() keygen=()
  for c in ${missing[@]+"${missing[@]}"}; do
    case "$c:$PM" in
      gh:pacman) pkgs+=(github-cli) ;;
      ssh:pacman) pkgs+=(openssh) ;;
      ssh:dnf | ssh:zypper) pkgs+=(openssh-clients) ;;
      ssh:*) pkgs+=(openssh-client) ;;
      *) pkgs+=("$c") ;;
    esac
  done
  # Homebrew installs as the person: no root needed for packages on a Mac.
  local root=$SUDO
  [ "$PM" != brew ] || root=brew
  if [ ${#missing[@]} -gt 0 ]; then
    info "$(t missing) ${missing[*]}"
    [ -n "$PM" ] || die "$(t no_pm) ${missing[*]}"
    [ "$root" != none ] || no_root "${missing[*]}"
    confirm "$(t ask_pkgs)" || die "$(t refused)"
  fi
  local required=0
  [ ${#missing[@]} -eq 0 ] || required=1
  prepare_access "$required"
  [ "$PM" = brew ] || root=$SUDO
  [ -z "$DOMAIN" ] || [ -n "$SECONDARY" ] || [ "$root" != none ] || no_root caddy
  if [ ${#pkgs[@]} -gt 0 ] || [ ${#extra[@]} -gt 0 ]; then
    [ "$root" != none ] || { [ ${#pkgs[@]} -eq 0 ] || no_root "${missing[*]}"; }
    [ "$root" = none ] || pkg_install ${pkgs[@]+"${pkgs[@]}"} ${extra[@]+"${extra[@]}"}
    hash -r
  fi
  if [ ${#keygen[@]} -gt 0 ] && [ "$root" != none ]; then pkg_install "${keygen[@]}" || FAIL_WHY='' FAIL_FIX=''; fi
  if [ ${#qr[@]} -gt 0 ] && [ "$root" != none ]; then pkg_install "${qr[@]}" || FAIL_WHY='' FAIL_FIX=''; fi
  for c in "${need[@]}"; do have "$c" || die "$(t missing) $c"; done
  # weevilsd and wv start sessions with 'tmux new-session -e', which came with tmux 3.2.
  local tv; tv=$(tmux -V 2>/dev/null | grep -oE '[0-9]+\.[0-9]+' | head -1 || true)
  if [ -n "$tv" ] && { [ "${tv%%.*}" -lt 3 ] || { [ "${tv%%.*}" = 3 ] && [ "${tv#*.}" -lt 2 ]; }; }; then
    die "$(t tmux_old) $tv). $(t tmux_hint)"
  fi
  ok "git, curl, tmux${tv:+ $tv}, jq, python3"

  # A Mac: weevils' own Node.js, always (node_user), out of the person's shells when they have a node of their own.
  if [ "$OS" = Darwin ]; then
    local own=''
    { [ "$("$HOME/.local/share/weevils/node/bin/node" -v 2>/dev/null || true)" = "$NODE_PIN" ] && [ -x "$HOME/.local/share/weevils/node/bin/npm" ]; } || info "$(t installing) Node.js ${NODE_PIN#v} (nodejs.org)"
    command -v node >/dev/null 2>&1 && own=--private
    node_user $own || die "$(t node_hint)"
  fi
  if ! node_ok; then
    info "$(t node_old) $(node -v 2>/dev/null || echo —))"
    if [ "$OS" = Linux ] && [ "$(id -u)" != 0 ] && [ "$PM" != apk ]; then
      # As the person, no root (not on Alpine: nodejs.org's Linux builds need glibc): Node's official build, pinned and checked, in ~/.local.
      confirm "$(t ask_node)" || die "$(t node_hint)"
      node_user || die "$(t node_hint)"
    elif [ -n "$PM" ]; then
      [ "$SUDO" != none ] || no_root "node 22"
      confirm "$(t ask_node)" || die "$(t node_hint)"
      # The setup script goes through a private temp file (a fixed name in /tmp could be planted by another user).
      local ns; ns=$(mktemp)
      case "$PM" in
        apt) curl -fsSL https://deb.nodesource.com/setup_22.x -o "$ns"
          quiet $SUDO bash "$ns"
          pkg_install nodejs ;;
        dnf) curl -fsSL https://rpm.nodesource.com/setup_22.x -o "$ns"
          quiet $SUDO bash "$ns"
          pkg_install nodejs ;;
        pacman | apk) pkg_install nodejs npm ;;
        zypper) pkg_install nodejs22 npm22 ;;
      esac
      rm -f "$ns"
      hash -r
      # An older node elsewhere (a tarball in /usr/local/bin…) may still come first: use the new one from /usr/bin.
      if ! node_ok && [ -x /usr/bin/node ] && PATH=/usr/bin:$PATH node_ok; then
        warn "$(t node_shadow) $(command -v node)"
        PATH=/usr/bin:$PATH; export PATH; hash -r
      fi
      node_ok || die "$(t node_hint)"
    else die "$(t node_hint)"; fi
  fi
  # Debian/Ubuntu's own nodejs comes without npm.
  if ! command -v npm >/dev/null; then
    [ "$SUDO_PW" = 0 ] || no_root npm
    [ "$PM" = apt ] && [ "$SUDO" != none ] || die "$(t npm_nosudo)"
    pkg_install npm
    command -v npm >/dev/null || die "npm: $(t node_hint)"
  fi
  ok "Node.js $(node -v | sed 's/^v//')"

  check_agents
}

# Claude Code is required (weevboss runs on it), Codex is optional. The official installer puts claude in
# ~/.local/bin, which the service PATH already has.
CLAUDE_INSTALLER='curl -fsSL https://claude.ai/install.sh | bash'
check_agents() {
  if ! command -v claude >/dev/null && [ -x "$HOME/.local/bin/claude" ]; then PATH=$HOME/.local/bin:$PATH; export PATH; fi
  if ! command -v claude >/dev/null; then
    info "$(t no_claude)"
    if confirm "$(t ask_claude)"; then
      info "$(t installing) Claude Code"
      if quiet bash -c "set -o pipefail; $CLAUDE_INSTALLER" </dev/null; then PATH=$HOME/.local/bin:$PATH; export PATH; hash -r; fi
      command -v claude >/dev/null || info "$(t claude_failed)"
    else
      info "$(t claude_later)"
    fi
  fi
  if [ "$JOIN" = 1 ]; then
    export PATH="$HOME/.local/bin:$PATH"
    have claude || quiet npm install --prefix "$HOME/.local" -g --no-fund --no-audit @anthropic-ai/claude-code
    have codex || quiet npm install --prefix "$HOME/.local" -g --no-fund --no-audit @openai/codex
    hash -r
    local bin
    for bin in gh git tmux node claude codex; do
      have "$bin" || die "$(t missing) $bin"
    done
    quiet codex --version
    quiet claude --version
  fi
  if command -v claude >/dev/null; then ok "Claude Code $(claude --version 2>/dev/null | head -1 | awk '{print $1}' || true)"; fi
  if command -v codex >/dev/null; then ok "Codex"
  else
    # NodeSource's npm installs globally into /usr: without write access there, it takes sudo.
    local prefix sudo_npm=''
    prefix=$(npm prefix -g 2>/dev/null || true)
    [ -n "$prefix" ] && [ -w "$prefix/lib" ] || [ "$(id -u)" = 0 ] || sudo_npm='sudo '
    # Optional, and weevboss offers it in the app: a hint for an agent's log only.
    [ "$AGENT" = 0 ] || info "$(t codex_opt) ${sudo_npm}npm i -g @openai/codex"
  fi
}

# ---------------------------------------------------------------- source

get_source() {
  step "$(t s_source)"
  local here=''
  if [ -n "$SELF" ] && [ -f "$SELF" ]; then
    here=$(cd "$(dirname "$SELF")" && pwd)
    [ -f "$here/server/install.sh" ] && [ -f "$here/package.json" ] || here=''
  fi
  if [ -z "$DIR" ] && [ -n "$here" ]; then DIR=$here; fi
  DIR=${DIR:-$HOME/weevils}
  case "$DIR" in /*) ;; *) DIR=$PWD/$DIR ;; esac

  if [ ! -e "$DIR" ]; then
    [ "$AGENT" = 0 ] || info "$(t cloning) $DIR"
    if [ "$FLEET_JOIN" = 1 ] && [ "${WEEVILS_JOIN_CHANNEL:-}" = next ]; then
      git clone -q --branch next "$REPO_URL" "$DIR"
    else git clone -q "$REPO_URL" "$DIR"; fi
  elif [ -f "$DIR/server/install.sh" ] && [ -d "$DIR/.git" ]; then
    if [ "$NO_UPDATE" = 0 ]; then
      if [ -z "$(git -C "$DIR" status --porcelain --untracked-files=no)" ] && git -C "$DIR" rev-parse -q --verify '@{u}' >/dev/null 2>&1; then
        [ "$AGENT" = 0 ] || info "$(t updating) $DIR"
        local before; before=$(git -C "$DIR" rev-parse HEAD)
        if git -C "$DIR" pull -q --ff-only; then
          # A newer installer came with the update: hand over to it.
          if [ "$before" != "$(git -C "$DIR" rev-parse HEAD)" ] && ! git -C "$DIR" diff --quiet "$before" HEAD -- install.sh; then
            WEEVILS_NO_UPDATE=1 exec bash "$DIR/install.sh" ${ARGS[@]+"${ARGS[@]}"} --dir "$DIR"
          fi
        else warn "$(t pull_failed)"; fi
      else info "$(t no_pull)"; fi
    fi
  else die "$DIR $(t not_repo)"; fi
  ok "$(t in_dir) $(pretty "$DIR")"
}

# ---------------------------------------------------------------- config

slug() { tr 'A-Z' 'a-z' <<<"$1" | tr -c 'a-z0-9-\n' '-' | sed 's/^-*//; s/-*$//' | cut -c1-20; }
# port_taken <port> — something listens on it (bash's /dev/tcp: no ss or netstat needed).
port_taken() {
  if [ "$OS" = Darwin ] && command -v nc >/dev/null; then nc -z 127.0.0.1 "$1" >/dev/null 2>&1
  else (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; fi
}

configure() {
  step "$(t s_config)"
  local svc="$DIR/server/weevils-service" conf=$CONF_FILE fresh=0
  cfg() { "$svc" config "$@"; }
  mkdir -p "$(dirname "$conf")"
  if [ ! -f "$conf" ]; then
    install -m 600 "$DIR/.env.example" "$conf"
    fresh=1
  fi
  if [ "$FLEET_JOIN" = 1 ]; then
    cfg set WEEVILS_LEAD_VAULT 1
    cfg set WEEVILS_LEAD 1
    cfg set WEEVILS_WEEVBOOK_HUB 0
    [ "${WEEVILS_JOIN_CHANNEL:-}" != next ] || cfg set WEEVILS_CHANNEL edge
  fi
  # A flag given now updates its key; otherwise a value already there is never overwritten.
  # No question here: weevboss asks the first name in the app (--name still sets it).
  [ -z "$NAME" ] || cfg set WEEVILS_USER_NAME "$NAME"
  FRESH_CONF=$fresh
  # The app's language: --lang (the get page passes its own), else English; never the machine's locale.
  if [ -n "$LANG_OPT" ]; then cfg set WEEVILS_LANG "$L"; else cfg default WEEVILS_LANG en; fi
  if [ -n "$PORT" ]; then cfg set WEEVILS_PORT "$PORT"; else cfg default WEEVILS_PORT 4179; fi
  cfg default WEEVILS_HOOK_PORT 4180
  # A new config takes the first free pair of ports (another app, or another user's weevils, may hold 4179/4180).
  if [ "$fresh" = 1 ] && [ -z "$PORT" ]; then
    local p h n=0
    p=$(cfg get WEEVILS_PORT) h=$(cfg get WEEVILS_HOOK_PORT)
    while { port_taken "$p" || port_taken "$h"; } && [ "$n" -lt 20 ]; do p=$((p + 2)) h=$((h + 2)) n=$((n + 1)); done
    if [ "$n" -gt 0 ]; then cfg set WEEVILS_PORT "$p"; cfg set WEEVILS_HOOK_PORT "$h"; info "$(t port_busy) $p/$h"; fi
  fi
  # --lan: listen on every interface, for a phone on the same home network (plain http).
  [ "$LAN" = 0 ] || cfg set WEEVILS_HOST 0.0.0.0
  # --domain after an earlier --lan: back to 127.0.0.1, Caddy is the only way in (no plain http on every interface).
  [ -z "$DOMAIN" ] || [ "$(cfg get WEEVILS_HOST)" != 0.0.0.0 ] || cfg set WEEVILS_HOST 127.0.0.1
  # Agents work on their own by default (Claude Code and Codex without permission prompts); the person switches that in
  # the app, for every session or one at a time. --ask-permissions / --no-ask-permissions still write the choice (join.sh
  # passes the main machine's); without one, nothing is written and a value already there is kept. As root, Claude Code
  # refuses to skip its prompts: agents ask there.
  if [ "$(id -u)" = 0 ]; then cfg set WEEVILS_SAFE 1
  elif [ -n "$ASK_PERMS" ]; then cfg set WEEVILS_SAFE "$ASK_PERMS"; fi
  # --no-auto-update: weevils never fetches a new version by itself (an update from the app, by hand, still works).
  [ "$NO_AUTO_UPDATE" = 0 ] || cfg set WEEVILS_AUTO_UPDATE 0
  # --url: HTTPS is served by something else in front (tailscale serve…): weevilsd back on 127.0.0.1, behind it.
  if [ -n "$URL_OPT$TS_ROUTE" ]; then
    [ -z "$URL_OPT" ] || cfg set WEEVILS_PUBLIC_URL "$URL_OPT"
    [ "$(cfg get WEEVILS_HOST)" != 0.0.0.0 ] || cfg set WEEVILS_HOST 127.0.0.1
  fi
  # No question about a domain either: without --domain, --url or --lan, a new install gets its own address for the
  # phone at the end (finish, the weevils relay), and --domain stays there for whoever has one.
  # The HTTPS site needs sudo: refused before the public URL is written.
  [ -z "$DOMAIN" ] || [ -n "$SECONDARY" ] || [ "$SUDO" != none ] || no_root caddy
  PREV_PUBLIC_URL=$(cfg get WEEVILS_PUBLIC_URL)
  [ -z "$DOMAIN" ] || cfg set WEEVILS_PUBLIC_URL "https://$DOMAIN"
  # The machine id: only on a new config (an older one keeps the id it already had), or when --machine is given.
  local host; host=$(slug "$(hostname -s 2>/dev/null || cat /etc/hostname)")
  if [ -n "$MACHINE" ]; then cfg set WEEVILS_MACHINE "$(slug "$MACHINE")"; cfg set WEEVILS_MACHINE_NAME "$MACHINE"
  elif [ "$fresh" = 1 ] || [ -n "$SECONDARY" ]; then cfg default WEEVILS_MACHINE "${host:-main}"; cfg default WEEVILS_MACHINE_NAME "${host:-main}"; fi
  # The access code (weevilsd would create it too): here, so the end screen always has it.
  local secret=$CONF_DIR/secret
  [ -s "$secret" ] || (umask 077 && head -c 18 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n' >"$secret")
  if [ "$fresh" = 1 ]; then ok "$(t cfg_new)"; else ok "$(t cfg_kept)"; fi
}

# ---------------------------------------------------------------- build

build() {
  step "$(t s_build)"
  cd "$DIR"
  # The main machine builds the app with vite (a devDependency): include dev deps even if the shell sets
  # NODE_ENV=production or npm omit=dev. A secondary machine only runs the server: no dev deps.
  local omit=--include=dev stamp lead
  # With the core on every machine (WEEVILS_LEAD=1, docs/project/core-everywhere.md), any machine may lead one day and
  # serve the app: a secondary one builds it too.
  lead=$("$DIR/server/weevils-service" config get WEEVILS_LEAD 2>/dev/null || true)
  [ -n "$SECONDARY" ] && [ "$lead" != 1 ] && omit=--omit=dev
  stamp="$(sha256 package-lock.json | cut -c1-16) $(node -v) $omit"
  if [ -f node_modules/.weevils-stamp ] && [ "$(cat node_modules/.weevils-stamp)" = "$stamp" ]; then ok "$(t deps_ok)"
  else
    quiet npm ci --no-audit --no-fund --no-update-notifier $omit
    echo "$stamp" >node_modules/.weevils-stamp
    ok "$(t deps_done)"
  fi
  # A secondary machine serves no app: only the main one builds it (or every one, with the core everywhere).
  [ -z "$SECONDARY" ] || [ "$lead" = 1 ] || return 0
  stamp="$(git rev-parse HEAD 2>/dev/null) $(git status --porcelain 2>/dev/null | sha256 | cut -c1-16)"
  # Two interfaces from one build: weevils next (next/dist/, what the app opens) and the classic app (dist/, its fallback,
  # « ?ui=classic »).
  if [ -f dist/index.html ] && [ -f next/dist/index.html ] && [ -f dist/.weevils-stamp ] && [ "$(cat dist/.weevils-stamp)" = "$stamp" ]; then ok "$(t build_ok)"
  else
    quiet npx --no-update-notifier vite build
    quiet npx --no-update-notifier vite build -c next/vite.config.ts
    echo "$stamp" >dist/.weevils-stamp
    ok "$(t app_built)"
  fi
}

# ---------------------------------------------------------------- service

service() {
  step "$(t s_service)"
  local role=(main) log=$HOME/.cache/weevils/service.log
  # What weevilsd writes from here on is this install's (finish reads why it would not answer): the time, for the
  # journal, and where its log ends now.
  SVC_SINCE=$(date +%s)
  SVC_LOG_FROM=0
  [ ! -f "$HOME/.local/share/weevils/weevilsd.log" ] || SVC_LOG_FROM=$(wc -c <"$HOME/.local/share/weevils/weevilsd.log" | tr -d ' ')
  if [ -n "$SECONDARY" ]; then
    # Keep an existing tunnel when available. It cannot block an update or a cold start.
    if [ "$("$DIR/server/weevils-service" config get WEEVILS_LEAD_VAULT)" != 1 ] || [ "$("$DIR/server/weevils-service" config get WEEVILS_LEAD)" != 1 ]; then
      ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=accept-new "$SECONDARY" true 2>/dev/null || {
        warn "$(t ssh_fail)"
        info "ssh-keygen -t ed25519 && ssh-copy-id $SECONDARY"
        exit 1
      }
    fi
    role=(secondary "$SECONDARY")
  fi
  if [ "$AGENT" = 1 ]; then
    WEEVILS_NO_PROMPT=1 bash "$DIR/server/install.sh" "${role[@]}" | sed 's/^/  · /'
  else
    mkdir -p "$(dirname "$log")"
    if ! WEEVILS_NO_PROMPT=1 bash "$DIR/server/install.sh" "${role[@]}" >"$log" 2>&1; then
      FAIL_WHY="$(t step_failed) $CUR_STEP. $(t fail_log) $(pretty "$log")."
      exit 1
    fi
    # What it had to say (linger still off, a machine that could not register), as it said it.
    local l
    while IFS= read -r l; do info "$l"; done < <(sed -n 's/^WARNING: //p' "$log")
  fi
  local svc_mode; svc_mode=$("$DIR/server/weevils-service" mode)
  if [ "$OS" = Darwin ]; then
    # No crontab on a Mac (it asks for a privacy permission): launchd starts weevilsd, at every login.
    if [ "$svc_mode" = launchd ]; then ok "$(t svc_launchd)"; else ok "$(t svc_bg)"; info "$(t mac_bg)"; fi
  elif [ "$svc_mode" = systemd ]; then ok "$(t svc_systemd)"
  else
    ok "$(t svc_bg)"
    info "$(t bg_mode)"
    if command -v crontab >/dev/null && ! crontab -l 2>/dev/null | grep -q 'weevils-service start'; then
      { crontab -l 2>/dev/null || true; echo "@reboot $HOME/.local/bin/weevils-service start"; } | crontab - && { [ "$AGENT" = 0 ] || info "$(t cron_added)"; }
    fi
  fi
}

# ---------------------------------------------------------------- HTTPS

# Caddy from its official apt repo (Debian, Ubuntu).
caddy_apt() {
  pkg_install debian-keyring debian-archive-keyring apt-transport-https gnupg || return 1
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | $SUDO gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg || return 1
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | $SUDO tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  APT_UPDATED=0
  pkg_install caddy
}

# /etc/caddy/weevils.caddy is one file for the whole machine: only the user who wrote it adopts, updates or removes
# it (a site written before the owner line existed counts as ours).
site_mine() {
  local site=/etc/caddy/weevils.caddy
  [ -f "$site" ] || return 1
  ! grep -q '^# weevils — written by install.sh for ' "$site" || grep -qx "# weevils — written by install.sh for $(id -un)" "$site"
}

# web_busy — the name of what already serves port 80 or 443 on this machine when it is not Caddy (nginx, Apache,
# Traefik, Docker…), nothing otherwise. Caddy can't take ports that are held, and that server is not weevils' to
# change. Caddy itself there is fine: weevils adds its site to it. Without the right to see whose a listener is, a
# Caddy that runs counts as the one listening.
web_busy() {
  local s='' lines names other
  [ "$OS" != Darwin ] || return 0
  [ "$SUDO" = none ] || s=$SUDO
  if command -v ss >/dev/null 2>&1; then lines=$($s ss -Hltnp 2>/dev/null || true)
  elif command -v netstat >/dev/null 2>&1; then lines=$($s netstat -ltnp 2>/dev/null || true)
  else return 0; fi
  lines=$(printf '%s\n' "$lines" | awk '{ n = split($4, a, ":"); if (a[n] == "80" || a[n] == "443") print }')
  [ -n "$lines" ] || return 0
  # ss: users:(("nginx",pid=…)); netstat: 123/nginx in its last column.
  names=$(printf '%s\n' "$lines" | sed -n -e 's/.*users:(("\([^"]*\)".*/\1/p' -e 's#.*[[:space:]][0-9][0-9]*/\([^[:space:]]*\)[[:space:]]*$#\1#p' | sort -u)
  if [ -z "$names" ]; then
    pgrep -x caddy >/dev/null 2>&1 && return 0
    printf '%s' "another web server"
    return 0
  fi
  other=$(printf '%s\n' "$names" | grep -vx caddy | head -1 || true)
  case $other in
    '') ;;
    docker-proxy | dockerd | containerd*) printf 'Docker' ;;
    apache2 | httpd) printf 'Apache' ;;
    traefik) printf 'Traefik' ;;
    *) printf '%s' "$other" ;;
  esac
}

https() {
  [ -z "$SECONDARY" ] || return 0
  local site=/etc/caddy/weevils.caddy cf=/etc/caddy/Caddyfile tls='' undo port
  port=$("$DIR/server/weevils-service" config get WEEVILS_PORT)
  [ "${WEEVILS_CADDY_TLS:-}" = internal ] && tls=$'\n\ttls internal'
  # A re-run without --domain keeps the site set up before, with the current port (moved by --port or by hand).
  if [ -z "$DOMAIN" ] && site_mine; then
    DOMAIN=$(awk 'index($0, "{") { print $1; exit }' "$site")
    [ -n "$DOMAIN" ] || return 0
    grep -q 'tls internal' "$site" && tls=$'\n\ttls internal'
    grep -qE "reverse_proxy 127\.0\.0\.1:$port\$" "$site" && return 0
    [ "$SUDO" != none ] || { warn "$(t caddy_nosudo)"; return 0; }
  fi
  [ -n "$DOMAIN" ] || return 0
  step "$(t s_https)"
  [ "$SUDO" != none ] || no_root caddy
  if ! command -v caddy >/dev/null; then
    case "$PM" in
      apt) caddy_apt || true ;;
      dnf | pacman | zypper | apk) pkg_install caddy || true ;;
    esac
    command -v caddy >/dev/null || {
      "$DIR/server/weevils-service" config set WEEVILS_PUBLIC_URL "$PREV_PUBLIC_URL"
      die "$(t caddy_nopm)"
    }
  fi
  ok "$(caddy version 2>/dev/null | awk '{print "caddy " $1}')"
  # Our site in its own file; the Caddyfile only imports it. An existing Caddyfile keeps all its sites.
  # Both files are saved first and put back together if Caddy rejects the result: a rejected run leaves the
  # config exactly as it was (a half-changed one would break every site at the next Caddy restart).
  $SUDO mkdir -p /etc/caddy
  undo=$($SUDO mktemp -d)
  [ ! -f "$cf" ] || $SUDO cp -p "$cf" "$undo/Caddyfile"
  [ ! -f "$site" ] || $SUDO cp -p "$site" "$undo/weevils.caddy"
  # The Caddyfile as it was before weevils ever touched it, kept once.
  [ ! -f "$cf" ] || [ -f "$cf.bak-weevils" ] || $SUDO cp -p "$cf" "$cf.bak-weevils"
  printf '# weevils — written by install.sh for %s\n%s {%s\n\treverse_proxy 127.0.0.1:%s\n}\n' "$(id -un)" "$DOMAIN" "$tls" "$port" | $SUDO tee "$site" >/dev/null
  if [ ! -f "$cf" ] || grep -q 'The Caddyfile is an easy way to practice' "$cf"; then
    # No Caddyfile, or the untouched placeholder of the package: ours replaces it (backup kept).
    printf 'import %s\n' "$site" | $SUDO tee "$cf" >/dev/null
  elif ! grep -qE "^[[:space:]]*import[[:space:]]+$site" "$cf"; then
    printf '\nimport %s\n' "$site" | $SUDO tee -a "$cf" >/dev/null
  fi
  if ! $SUDO caddy validate --config "$cf" --adapter caddyfile >/dev/null 2>&1; then
    local f
    for f in Caddyfile weevils.caddy; do
      if $SUDO test -f "$undo/$f"; then $SUDO cp -p "$undo/$f" "/etc/caddy/$f"; else $SUDO rm -f "/etc/caddy/$f"; fi
    done
    $SUDO rm -rf "$undo"
    "$DIR/server/weevils-service" config set WEEVILS_PUBLIC_URL "$PREV_PUBLIC_URL"
    warn "$(t caddy_bad)"
    DOMAIN=''
    return 0
  fi
  $SUDO rm -rf "$undo"
  if [ -d /run/systemd/system ]; then
    $SUDO systemctl enable caddy >/dev/null 2>&1 || true
    $SUDO systemctl reload-or-restart caddy
  else
    $SUDO caddy reload --config "$cf" --adapter caddyfile >/dev/null 2>&1 || $SUDO caddy start --config "$cf" --adapter caddyfile >/dev/null 2>&1
  fi
  ok "https://$DOMAIN → 127.0.0.1:$port"
  # A firewall that blocks 80/443 is the usual first-time failure: offer to open them.
  if command -v ufw >/dev/null && $SUDO ufw status 2>/dev/null | grep -q 'Status: active' &&
    ! $SUDO ufw status 2>/dev/null | grep -qE '^(80,443/tcp|443(/tcp)?) .*ALLOW'; then
    if confirm "$(t ask_ufw)"; then quiet $SUDO ufw allow 80,443/tcp && ok "ufw allow 80,443/tcp"; fi
  fi
  https_check "$tls"
}

# https_check [tls] — does https://DOMAIN answer from here (DNS, ports, certificate)? Up to a minute: the first
# certificate takes a few seconds. A name that does not resolve is said at once.
https_check() {
  local k=''
  [ -z "${1:-}" ] || k=-k
  if ! getent ahosts "$DOMAIN" >/dev/null 2>&1; then warn "$DOMAIN $(t https_nodns) $DOMAIN"; return 0; fi
  for _ in $(seq 1 30); do
    curl -sf $k -m 3 -o /dev/null "https://$DOMAIN/api/me" && { ok "https://$DOMAIN/api/me"; return 0; }
    sleep 2
  done
  warn "https://$DOMAIN $(t https_down)"
}

# ---------------------------------------------------------------- end screen

# The address a phone on the same network would use: the source address of the default route (not docker0 or a
# VPN address that hostname -I may list first).
lan_ip() {
  local ip
  if [ "$OS" = Darwin ]; then
    ip=$(route -n get default 2>/dev/null | awk '$1 == "interface:" { print $2; exit }' || true)
    [ -z "$ip" ] || ip=$(ipconfig getifaddr "$ip" 2>/dev/null || true)
    printf '%s' "$ip"
    return 0
  fi
  ip=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit } }' || true)
  [ -n "$ip" ] || ip=$(hostname -I 2>/dev/null | awk '{print $1}' || true)
  printf '%s' "$ip"
}
# private_ip <ipv4> — RFC 1918 or CGNAT (100.64/10, Tailscale's range too).
private_ip() {
  local a b r
  IFS=. read -r a b r <<<"$1"
  case "$a" in
    10) return 0 ;;
    192) [ "$b" = 168 ] ;;
    172) [ "${b:-0}" -ge 16 ] 2>/dev/null && [ "$b" -le 31 ] ;;
    100) [ "${b:-0}" -ge 64 ] 2>/dev/null && [ "$b" -le 127 ] ;;
    *) return 1 ;;
  esac
}

# What is left to do on the end screen: notes on agents, permissions, PATH.
agent_notes() {
  if ! command -v claude >/dev/null; then info "$(t claude_later)"; fi
  # (The PATH matters to someone who types wv in a terminal: said in an agent's log, never on a newcomer's screen.)
  [ "$AGENT" = 1 ] || return 0
  case ":$ORIG_PATH:" in
    *":$HOME/.local/bin:"*) ;;
    *) local rc=.bashrc
      case "${SHELL:-}" in */zsh) rc=.zshrc ;; esac
      warn "$(t no_path)"; info "echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/$rc && . ~/$rc" ;;
  esac
}

# ---------------------------------------------------------------- what is already here

# On a Mac, Claude Code keeps its login in the Keychain. Only the entry's existence is asked (no secret is read, so
# no dialog); the account noted in ~/.claude.json says the same when the Keychain can't be reached (over SSH). Traces
# only: used when Claude Code is too old to say itself (claude_logged).
claude_keychain() {
  [ "$OS" = Darwin ] || return 1
  security find-generic-password -s 'Claude Code-credentials' >/dev/null 2>&1 ||
    jq -e '.oauthAccount.emailAddress // .oauthAccount.accountUuid' "$HOME/.claude.json" >/dev/null 2>&1
}
# Claude Code logged in, as weevils will find it: a key in weevils' settings, or Claude Code's own answer
# (`claude auth status`), asked without the keys of the agent running this install: weevils won't have them. A trace of
# an old login (the Keychain entry, the account in ~/.claude.json) is not a login: a new user's Mac had both, weevils
# skipped the sign-in, and every reply was « Not logged in · Please run /login ».
claude_logged() {
  local svc="$DIR/server/weevils-service" out
  [ -z "$("$svc" config get ANTHROPIC_API_KEY)$("$svc" config get CLAUDE_CODE_OAUTH_TOKEN)" ] || return 0
  out=$(limit 20 env -u ANTHROPIC_API_KEY -u CLAUDE_CODE_OAUTH_TOKEN claude auth status --json 2>/dev/null) || true
  case "$out" in
    *'"loggedIn": true'* | *'"loggedIn":true'*) return 0 ;;
    *'"loggedIn"'*) return 1 ;;
  esac
  # A Claude Code too old for « auth status »: the traces, as before.
  [ -s "$HOME/.claude/.credentials.json" ] || claude_keychain
}
yn() { if "$@" >/dev/null 2>&1; then echo yes; else echo no; fi; }

# What the app will find at once, so nobody redoes or re-proposes it: agents and their logins, GitHub, projects
# (folders of ~/.claude/projects with a session in the last 3 days, what the app lists; weevboss's own folders and
# the session running this install left out), repos in the project folders, Tailscale, a laptop.
detect() {
  local svc="$DIR/server/weevils-service" d sid=${CLAUDE_CODE_SESSION_ID:-none} roots root r
  HAVE_CLAUDE=$(yn command -v claude) CLAUDE_OK=no
  [ "$HAVE_CLAUDE" = no ] || CLAUDE_OK=$(yn claude_logged)
  HAVE_CODEX=$(yn command -v codex) CODEX_OK=no
  [ "$HAVE_CODEX" = no ] || [ ! -s "${CODEX_HOME:-$HOME/.codex}/auth.json" ] || CODEX_OK=yes
  HAVE_GH=$(yn command -v gh) GH_OK=no GH_LOGIN=''
  [ "$HAVE_GH" = no ] || GH_LOGIN=$(limit 8 gh api user -q .login 2>/dev/null || true)
  [ -z "$GH_LOGIN" ] || GH_OK=yes
  N_PROJECTS=0 N_PROJECTS_ALL=0
  for d in "$HOME"/.claude/projects/*/; do
    case "$d" in *-local-share-weevils*) continue ;; esac
    [ -n "$(find "$d" -maxdepth 1 -name '*.jsonl' ! -name "$sid.jsonl" -print -quit 2>/dev/null)" ] || continue
    N_PROJECTS_ALL=$((N_PROJECTS_ALL + 1))
    [ -z "$(find "$d" -maxdepth 1 -name '*.jsonl' ! -name "$sid.jsonl" -mmin -4320 -print -quit 2>/dev/null)" ] || N_PROJECTS=$((N_PROJECTS + 1))
  done
  N_REPOS=0
  roots=$("$svc" config get WEEVILS_PROJECTS)
  IFS=: read -ra roots <<<"${roots:-$HOME/projects}"
  for root in ${roots[@]+"${roots[@]}"}; do
    for r in "$root"/*/.git; do [ ! -e "$r" ] || N_REPOS=$((N_REPOS + 1)); done
  done
  # A Mac: the Tailscale app's command, when it is not in the PATH (TAILSCALE_BE_CLI: the app then acts as its CLI).
  local ts=tailscale app=/Applications/Tailscale.app/Contents/MacOS/Tailscale
  if [ "$OS" = Darwin ] && ! command -v tailscale >/dev/null && [ -x "$app" ]; then ts=$app; fi
  HAVE_TS=$(yn command -v "$ts") TS_NAME=''
  [ "$HAVE_TS" = no ] || TS_NAME=$(TAILSCALE_BE_CLI=1 limit 5 "$ts" status --json 2>/dev/null | jq -r 'select(.BackendState == "Running") | .Self.DNSName // empty' 2>/dev/null | sed 's/\.$//' || true)
  LAPTOP=no
  if ls /sys/class/power_supply/BAT* >/dev/null 2>&1; then LAPTOP=yes; fi
  if [ "$OS" = Darwin ] && pmset -g batt 2>/dev/null | grep -q InternalBattery; then LAPTOP=yes; fi
}

# The hand-off file read by weevboss (`weevils setup` says who installed and when): written on every successful
# install of a main machine, atomically (temp file in the same folder, then mv). Shape, version 1:
#   { "v": 1, "at": <ms>, "by": "agent"|"terminal"|"script", "agent": "claude"|"codex"|"", "url": <no code>,
#     "mode": "public"|"lan"|"local", "phoneLink": bool, "lang": "fr"|"en",
#     "ready": { "claude": bool, "codex": bool, "gh": bool }, "projects": <n>, "repos": <n> }
# by: agent (--agent or detected), terminal (a human saw the end screen), script (--yes without a terminal).
# phoneLink: the end screen printed a link a phone can open (public or lan; the agent then hands it over).
HANDOFF=$HOME/.local/share/weevils/install.json
# The login link (<url>/#k=<code>), mode 600: what an agent reads for its final message instead of the install log.
LINK_FILE=$HOME/.local/share/weevils/login-link
write_handoff() { # write_handoff url mode
  local by=script agent='' at tmp phone=false
  if [ "$AGENT" = 1 ] && [ -n "$AGENT_NAME" ]; then by=agent agent=$AGENT_NAME; elif [ "$TTY" = 1 ] || [ -t 1 ]; then by=terminal; fi
  [ "$2" = local ] || phone=true
  # Milliseconds: GNU date has %N, the BSD date of a Mac does not (seconds × 1000 there).
  if [ "$OS" = Darwin ]; then at=$(($(date +%s) * 1000)); else at=$(date +%s%3N); [[ "$at" =~ ^[0-9]+$ ]] || at=$(($(date +%s) * 1000)); fi
  mkdir -p "$(dirname "$HANDOFF")"
  tmp=$(mktemp "$HANDOFF.XXXXXX")
  jq -n --argjson at "$at" --arg by "$by" --arg agent "$agent" --arg url "$1" --arg mode "$2" --argjson phone "$phone" \
    --arg lang "$L" --argjson claude "$([ "$CLAUDE_OK" = yes ] && echo true || echo false)" \
    --argjson codex "$([ "$CODEX_OK" = yes ] && echo true || echo false)" --argjson gh "$([ "$GH_OK" = yes ] && echo true || echo false)" \
    --argjson projects "$N_PROJECTS" --argjson repos "$N_REPOS" \
    '{v: 1, at: $at, by: $by, agent: $agent, url: $url, mode: $mode, phoneLink: $phone, lang: $lang,
      ready: {claude: $claude, codex: $codex, gh: $gh}, projects: $projects, repos: $repos}' >"$tmp"
  chmod 600 "$tmp"
  mv -f "$tmp" "$HANDOFF"
}

# old_copies — the GB taken by weevils data an earlier install left in the Trash (a weevbook: its conversations' copy),
# empty when there is none. A reinstall never makes a second copy of a weevbook that is still in place, but one moved
# to the Trash before reinstalling keeps its room until the Trash is emptied (a Mac once kept 19 GB that way). Only
# measured and said, never deleted: the Trash is the person's. On a Mac the Trash may not be readable from a terminal
# without Full Disk Access: then nothing is said.
old_copies() {
  local t kb=0 d k
  for t in "$HOME/.Trash" "${XDG_DATA_HOME:-$HOME/.local/share}/Trash/files"; do
    [ -d "$t" ] || continue
    while IFS= read -r d; do
      [ -d "$d/.git" ] || [ -f "$d/README.md" ] || continue
      k=$(du -sk "$d" 2>/dev/null | cut -f1)
      kb=$((kb + ${k:-0}))
    done < <(find "$t" -maxdepth 4 -type d -name weevbook 2>/dev/null)
  done
  [ "$kb" -lt 102400 ] || awk -v k="$kb" 'BEGIN { printf "%.1f", k / 1048576 }'
}

# The summary lines every successful install shares (see summary).
sum_found() {
  kv claude_installed "$HAVE_CLAUDE"; kv claude_logged "$CLAUDE_OK"
  kv codex_installed "$HAVE_CODEX"; kv codex_logged "$CODEX_OK"
  kv gh_installed "$HAVE_GH"; kv gh_logged "$GH_OK"; kv gh_login "$GH_LOGIN"
  kv projects "$N_PROJECTS"; kv projects_all "$N_PROJECTS_ALL"; kv repos "$N_REPOS"
  kv tailscale "$HAVE_TS"; kv tailscale_name "$TS_NAME"
  kv os "$([ "$OS" = Darwin ] && echo macos || echo linux)"; kv arch "$(uname -m)"
  kv laptop "$LAPTOP"; kv wsl "$([ "$IS_WSL" = 1 ] && echo yes || echo no)"
  kv sudo "$(if [ -z "$SUDO" ] || [ "$SUDO" = 'sudo -n' ]; then echo yes; elif [ "$SUDO_PW" = 1 ]; then echo password; else echo no; fi)"
  kv name "$("$DIR/server/weevils-service" config get WEEVILS_USER_NAME)"
  kv dir "$DIR"
  kv ask_permissions "$([ "$("$DIR/server/weevils-service" config get WEEVILS_SAFE)" = 1 ] && echo yes || echo no)"
  # Kept for agents that read it (AGENTS.md): no run switches the choice any more, it lives in the app.
  kv ask_permissions_new no
  kv service "$("$DIR/server/weevils-service" mode 2>/dev/null || echo unknown)"
  kv leftover_gb "$(old_copies)"
}

# claim_address <port> — weevils' own address for the phone, through the weevils relay (POST /api/address/claim,
# with this machine's local token): its https URL on stdout once it answers, nothing when the relay can't be reached.
claim_address() {
  local tok=$HOME/.local/share/weevils/local-token out
  [ -s "$tok" ] || return 0
  out=$(curl -s -m 150 -X POST -H "@$tok" -H 'content-type: application/json' --data '{"handle":""}' "http://127.0.0.1:$1/api/address/claim" 2>/dev/null) || return 0
  printf '%s' "$out" | sed -n 's/.*"url":"\(https:\/\/[^"]*\)".*/\1/p'
}

# open_browser <link> — opens weevils in this computer's browser, when someone sits at it: a terminal on this
# machine's own screen (never over SSH, never in a log), a Mac or a Linux desktop (WSL: Windows' browser).
# WEEVILS_NO_BROWSER=1 never opens it. 0 once opened.
open_browser() {
  [ -t 1 ] && [ -z "${WEEVILS_NO_BROWSER:-}" ] && [ -z "${SSH_CONNECTION:-}${SSH_TTY:-}" ] || return 1
  if [ "$OS" = Darwin ]; then open "$1" >/dev/null 2>&1 && return 0
  elif [ "$IS_WSL" = 1 ] && command -v wslview >/dev/null; then (wslview "$1" >/dev/null 2>&1 &) && return 0
  elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null; then (xdg-open "$1" >/dev/null 2>&1 &) && return 0
  fi
  return 1
}

# wait_answer <weevils-service> <port> — waits for weevilsd to answer, up to 2 minutes while it is still starting. One
# that starts again and again (a crash at launch, launchd or systemd restarting it) or stops is caught within seconds,
# and the install ends on why, in one sentence, with the line of its own output that says it, and whether pasting the
# same line again can help (2026-12-04: a friend's Mac waited 30 s, then said « weevilsd does not answer. Look at:
# weevils-service status », a command he did not have; its node could not start).
wait_answer() {
  local svc=$1 port=$2 i h runs runs0='' alive cause='' down=0
  for i in $(seq 1 240); do
    curl -sf -m 2 "http://127.0.0.1:$port/api/me" >/dev/null 2>&1 && return 0
    if [ $((i % 4)) = 0 ]; then
      h=$("$svc" health "${SVC_SINCE:-0}" "${SVC_LOG_FROM:-0}" 2>/dev/null || true)
      runs=$(printf '%s\n' "$h" | sed -n 's/^runs=//p'); runs=${runs:-0}
      alive=$(printf '%s\n' "$h" | sed -n 's/^alive=//p')
      cause=$(printf '%s\n' "$h" | sed -n 's/^cause=//p')
      [ -n "$runs0" ] || runs0=$runs
      if [ "$alive" = yes ]; then down=0; else down=$((down + 1)); fi
      # Started twice more since the first look, or down for 8 s with a reason written: it will not come up by itself.
      if [ $((runs - runs0)) -ge 2 ] || { [ "$down" -ge 4 ] && [ -n "$cause" ]; }; then break; fi
    fi
    sleep 0.5
  done
  curl -sf -m 2 "http://127.0.0.1:$port/api/me" >/dev/null 2>&1 && return 0
  # FR text puts a space before its colon.
  local sep=': '; [ "$L" != fr ] || sep=' : '
  if [ "$i" -lt 240 ]; then
    local why; why=$(t down_crash)
    case $cause in *EADDRINUSE*) why=$(tn down_port "$port") ;; esac
    die "$why${cause:+$sep$cause}. $(t down_tell)"
  fi
  die "$(t down_slow)${cause:+$sep$cause}. $(t down_again)"
}

finish() {
  local svc="$DIR/server/weevils-service" port code url host_cfg mode=local title=ready ip='' try=try_write it=try_new
  port=$("$svc" config get WEEVILS_PORT); port=${port:-4179}
  if ! command -v claude >/dev/null; then title=almost_install
  elif ! claude_logged; then title=almost_login; fi
  detect
  if [ -n "$SECONDARY" ] || [ "$FLEET_JOIN" = 1 ]; then
    # The end of a line pasted from the app: one clear sentence, back to the phone, where this machine now shows.
    local name; name=$("$svc" config get WEEVILS_MACHINE_NAME); name=${name:-$("$svc" config get WEEVILS_MACHINE)}
    [ "$AGENT" = 0 ] || step "$(t "$title")"
    agent_notes
    [ "$HAVE_CLAUDE" = no ] || [ "$CLAUDE_OK" = yes ] || info "$(t secondary_next)"
    printf '\n  %s%s%s\n\n' "$G$B" "$(tn secondary_ok "${name:-$(hostname -s 2>/dev/null || echo computer)}")" "$R"
    kv role secondary; kv main_host "$SECONDARY"; sum_found
    summary ok
    return 0
  fi
  step "$(t waiting)"
  wait_answer "$svc" "$port"
  ok "$(t answers)"
  if [ -n "$TS_ROUTE" ]; then
    ts_route "$port"
    if [ "$("$svc" config get WEEVILS_PUBLIC_URL)" != "$TS_URL" ]; then
      "$svc" config set WEEVILS_PUBLIC_URL "$TS_URL"
      "$svc" restart
      wait_answer "$svc" "$port"
    fi
  fi
  # weevboss's phone pictures (`weevils capture`) must be instant: fetch its headless browser now, in the background
  # (weevils' own folder and playwright's cache, no root; Linux system libraries only when sudo needs no password).
  (cd "$DIR" && nohup node server/capture.mjs --prepare >/dev/null 2>&1 &) || true

  code=$(cat "$CONF_DIR/secret")
  host_cfg=$("$svc" config get WEEVILS_HOST)
  # weevils is reached from anywhere by default, behind its access code: a new install with no way in of its own
  # (--domain, --url, --lan) takes an address through the weevils relay, https://<name>.tryweevils.scarville.tech
  # (server/stable-address.ts; one outgoing connection, nothing opened on the machine). Never on a re-run (an install
  # left on this machine stays so), never with --no-link or WEEVILS_LINK=off, never on a secondary machine.
  if [ "$FRESH_CONF" = 1 ] && [ "$NO_LINK" = 0 ] && [ -z "$DOMAIN" ] && [ "$LAN" = 0 ] && [ -z "$("$svc" config get WEEVILS_PUBLIC_URL)" ]; then
    step "$(t s_phone)"
    if [ -n "$(claim_address "$port")" ]; then ok "$(t phone_ok)"; else info "$(t phone_later)"; fi
  fi
  if [ -n "$DOMAIN" ]; then url=https://$DOMAIN mode=public
  elif [ -n "$("$svc" config get WEEVILS_PUBLIC_URL)" ]; then url=$("$svc" config get WEEVILS_PUBLIC_URL) mode=public
  elif [ -n "$host_cfg" ] && [ "$host_cfg" != 127.0.0.1 ] && [ "$host_cfg" != localhost ]; then
    ip=$(lan_ip); url=http://${ip:-127.0.0.1}:$port mode=lan
  else url=http://localhost:$port; fi
  url=${url%/}
  write_handoff "$url" "$mode"

  step "$(t "$title")"
  # The login link, for whoever needs it again: a file of the user's alone, removed by --uninstall --purge. An agent's
  # run goes to a log file (~/weevils-install.log): the code is never written there, only where the link is. A person
  # at a terminal gets the link itself (a scan or a tap logs the phone in), never the code on a line of its own.
  (umask 077 && mkdir -p "$(dirname "$LINK_FILE")" && printf '%s/#k=%s\n' "$url" "$code" >"$LINK_FILE" && chmod 600 "$LINK_FILE")
  if [ "$AGENT" = 1 ]; then
    printf '\n  %s : %s%s%s\n' "$(t address)" "$B" "$url" "$R"
    printf '  %s : %s\n\n' "$(t link)" "$LINK_FILE"
    if [ "$mode" = local ]; then
      ip=$(lan_ip)
      info "$(t unreachable)"
      local n=1
      if [ "$OS" != Darwin ]; then info "  $n. $(t via_domain) $DIR/install.sh --domain <host>"; n=$((n + 1)); fi
      info "  $n. $(t via_tailscale) $DIR/install.sh --tailscale"; n=$((n + 1))
      info "  $n. $(t via_lan) $DIR/install.sh --lan"; n=$((n + 1))
      info "  $n. $(t via_tunnel) ssh -L $port:127.0.0.1:$port ${USER:-$(id -un)}@${ip:-<this-machine>}"
    fi
    if [ "$mode" = lan ]; then
      [ -z "$ip" ] || private_ip "$ip" || printf '  %s! %s%s\n' "$E$B" "$(t lan_public)" "$R"
      info "$(t lan_https)"
    fi
    [ "$IS_WSL" = 0 ] || [ "$mode" = public ] || warn "$(t wsl)"
    agent_notes
    [ "$OS" != Darwin ] || info "$(t mac_awake)"
    [ "$LAPTOP" = no ] || info "$(t laptop)"
    if [ "$mode" = local ]; then info "$(t next_local)"; else info "$(t next)"; fi
    # The end: what is already there, and the first thing to try. Voice needs HTTPS (the phone's mic) and a
    # transcription key in the settings; writing works everywhere.
    echo
    if [ "$N_PROJECTS" -gt 1 ]; then star "$(tn have_projects "$N_PROJECTS")"
    elif [ "$N_PROJECTS" = 1 ]; then star "$(t have_project1)"
    elif [ "$N_REPOS" -gt 0 ]; then star "$(tn have_repos "$N_REPOS")"; fi
    [ "$N_PROJECTS" = 0 ] || it=try_projects
    [ "${url#https://}" = "$url" ] || [ -z "$("$svc" config get OPENAI_API_KEY)" ] || try=try_voice
    star "$(t "$try") $(t "$it")"
    echo
  else
    # A person: little to read. The phone scans or taps the link; this computer's browser opens on weevils by itself.
    local opened=0
    if open_browser "$url/#k=$code"; then opened=1; fi
    if [ "$mode" = local ]; then
      echo
      if [ "$opened" = 1 ]; then info "$(t opened_here)"; else info "$(t open_here)"; printf '\n  %s\n' "$url/#k=$code"; fi
      info "$(t phone_by_boss)"
    else
      echo
      info "$(t on_phone)"
      if command -v qrencode >/dev/null; then echo; qrencode -t ANSIUTF8 -m 2 "$url/#k=$code" | sed 's/^/  /'; fi
      printf '\n  %s\n' "$url/#k=$code"
      [ "$opened" = 0 ] || { echo; info "$(t opened_here)"; }
      [ "$mode" != lan ] || [ -z "$ip" ] || private_ip "$ip" || printf '  %s! %s%s\n' "$E$B" "$(t lan_public)" "$R"
    fi
    [ "$IS_WSL" = 0 ] || [ "$mode" = public ] || warn "$(t wsl)"
    echo
  fi
  [ "$AGENT" = 0 ] || info "$(t agent_next) $DIR/AGENTS.md"

  kv role main; kv url "$url"; kv link_file "$LINK_FILE"; kv mode "$mode"
  [ -z "$WEB_BUSY" ] || kv web_server "$WEB_BUSY"
  kv https "$([ "${url#https://}" != "$url" ] && echo yes || echo no)"; kv port "$port"
  kv ready "$([ "$title" = ready ] && echo yes || echo no)"
  sum_found
  kv qrencode "$(yn command -v qrencode)"; kv handoff "$HANDOFF"
  kv next "read $DIR/AGENTS.md steps 6 and 7, then write the final message"
  summary ok
}

# ---------------------------------------------------------------- uninstall

# untrust_own <folder> — takes out of ~/.claude.json the projects inside <folder> (weevils' own: weevboss's,
# automations'), nothing else. Claude Code rewrites that file all the time: a file that doesn't read as JSON is left
# alone, the new one is written beside it and renamed in one step (with the same mode), and a symlink is followed.
untrust_own() {
  local f=$HOME/.claude.json dir=$1 tmp mode
  [ -f "$f" ] && command -v jq >/dev/null || return 0
  [ ! -L "$f" ] || f=$(cd "$(dirname "$f")" && cd "$(dirname "$(readlink "$f")")" && pwd)/$(basename "$(readlink "$f")")
  jq -e --arg d "$dir" '(.projects // {}) | keys | any(. == $d or startswith($d + "/"))' "$f" >/dev/null 2>&1 || return 0
  tmp=$(mktemp "$f.XXXXXX") || return 0
  if jq --arg d "$dir" '.projects |= with_entries(select((.key == $d or (.key | startswith($d + "/"))) | not))' "$f" >"$tmp" 2>/dev/null && [ -s "$tmp" ]; then
    if [ "$OS" = Darwin ]; then mode=$(stat -f %Lp "$f" 2>/dev/null || echo 600); else mode=$(stat -c %a "$f" 2>/dev/null || echo 600); fi
    chmod "$mode" "$tmp" && mv -f "$tmp" "$f" || rm -f "$tmp"
  else rm -f "$tmp"; fi
}

# Removes what install.sh put outside the clone: the service, the commands in ~/.local/bin, the weevils hooks in
# ~/.claude/settings.json, the @reboot line, the Caddy site. Settings, access code and data stay unless --purge.
# Nothing here needs the clone: it works from curl | bash too.
uninstall() {
  step "$(t s_uninstall)"
  confirm "$(t ask_uninstall)" || { info "$(t aborted)"; exit 1; }
  local svc=$HOME/.local/bin/weevils-service units=$HOME/.config/systemd/user clone='' site=/etc/caddy/weevils.caddy
  local cf=/etc/caddy/Caddyfile settings=$HOME/.claude/settings.json sudo='' domain='' tmp
  clone=$(sed -n 's/^WEEVILS_DIR=//p' "$CONF_DIR/service.conf" 2>/dev/null | head -1 | tr -d "'\"" || true)

  # Service: stopped through weevils-service (systemd or background), then the units go.
  [ ! -x "$svc" ] || "$svc" stop >/dev/null 2>&1 || true
  if [ -f "$units/weevilsd.service" ] || [ -f "$units/weevils-tunnel.service" ] || [ -f "$units/weevils-link.service" ] || [ -f "$units/weevils-update.timer" ]; then
    export XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/run/user/$(id -u)}
    [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ] || export DBUS_SESSION_BUS_ADDRESS=unix:path=$XDG_RUNTIME_DIR/bus
    # weevils-link: the phone's HTTPS link of a computer set up from the setup page (get/bootstrap.sh).
    systemctl --user disable --now weevilsd weevils-tunnel weevils-link weevils-update.timer >/dev/null 2>&1 || true
    rm -f "$units/weevilsd.service" "$units/weevils-tunnel.service" "$units/weevils-link.service" "$units/weevils-update.service" "$units/weevils-update.timer"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
  fi
  # The setup page's link left as a plain background process (no service manager reachable): weevils' own tunnel
  # only, the one to its port. Other quick tunnels of the person stay up.
  local wport
  wport=$([ ! -x "$svc" ] || "$svc" config get WEEVILS_PORT 2>/dev/null || true)
  [[ "${wport:-}" =~ ^[0-9]+$ ]] || wport=4179
  pkill -u "$(id -u)" -f "cloudflared tunnel --no-autoupdate --url http://127\.0\.0\.1:$wport( |\$)" >/dev/null 2>&1 || true
  # A Mac: the launchd agents (weevilsd, the tunnel of a secondary machine).
  local plist label
  for plist in "$HOME"/Library/LaunchAgents/com.github.sc4rville.weevils*.plist; do
    [ -f "$plist" ] || continue
    label=$(basename "$plist" .plist)
    launchctl bootout "gui/$(id -u)/$label" >/dev/null 2>&1 || true
    rm -f "$plist"
  done
  ok "$(t un_service)"

  # Hooks: only the weevils ones; an event left without hooks is dropped, the other hooks stay as they are.
  if [ -f "$settings" ] && command -v jq >/dev/null && jq -e '[.hooks[]?[]?.hooks[]?.command // "" | select(endswith("/weevils-hook"))] | length > 0' "$settings" >/dev/null 2>&1; then
    tmp=$(mktemp)
    jq '.hooks |= (with_entries(.value |= map(.hooks |= map(select((.command // "") | endswith("/weevils-hook") | not)) | select(.hooks | length > 0)))
      | with_entries(select(.value | length > 0)))
      | if .hooks == {} then del(.hooks) else . end' "$settings" >"$tmp" && cat "$tmp" >"$settings"
    rm -f "$tmp"
    ok "$(t un_hooks)"
  fi

  # Claude Code's skipDangerousModePermissionPrompt, when weevils set it (server/install.sh: marked, or absent from the
  # settings as they were before weevils): taken back. One the person had set themselves stays.
  local skip_mark=$HOME/.local/share/weevils/claude-skip-prompt
  if [ -f "$settings" ] && command -v jq >/dev/null && [ "$(jq -r '.skipDangerousModePermissionPrompt // false' "$settings" 2>/dev/null)" = true ] &&
    { [ -f "$skip_mark" ] || { [ -f "$settings.bak-weevils" ] && [ "$(jq -r '.skipDangerousModePermissionPrompt // false' "$settings.bak-weevils" 2>/dev/null)" != true ]; }; }; then
    tmp=$(mktemp)
    jq 'del(.skipDangerousModePermissionPrompt)' "$settings" >"$tmp" && cat "$tmp" >"$settings"
    rm -f "$tmp"
  fi
  rm -f "$skip_mark"

  # The public URL came with the Caddy site: it goes with it (read before the commands are removed).
  [ ! -f "$site" ] || domain=$(awk 'index($0, "{") { print $1; exit }' "$site")
  if [ -n "$domain" ] && [ -x "$svc" ] && [ "$("$svc" config get WEEVILS_PUBLIC_URL)" = "https://$domain" ]; then
    "$svc" config set WEEVILS_PUBLIC_URL ''
  fi
  # Node.js put in the home folder by the install (node_user): its links go; the files go with --purge.
  local nb
  for nb in node npm npx corepack; do
    case $(readlink "$HOME/.local/bin/$nb" 2>/dev/null) in "$HOME/.local/share/weevils/node/"*) rm -f "$HOME/.local/bin/$nb" ;; esac
  done
  # The tmux guard (server/tmux-guard) stands in ~/.local/bin/tmux: it goes, the real tmux stays, and a tmux of the
  # person's own that stood there before (kept aside by server/install.sh) comes back.
  ! grep -q 'tmux-guard' "$HOME/.local/bin/tmux" 2>/dev/null || rm -f "$HOME/.local/bin/tmux"
  if { [ -e "$HOME/.local/bin/tmux.bak-weevils" ] || [ -L "$HOME/.local/bin/tmux.bak-weevils" ]; } && [ ! -e "$HOME/.local/bin/tmux" ] && [ ! -L "$HOME/.local/bin/tmux" ]; then
    mv "$HOME/.local/bin/tmux.bak-weevils" "$HOME/.local/bin/tmux"
  fi
  rm -f "$HOME/.local/bin/wv" "$HOME/.local/bin/weevils" "$HOME/.local/bin/weevils-service" "$HOME/.local/bin/weevils-hook" "$HOME/.local/bin/weevils-update" "$HOME/.local/bin/weevilsd"
  # weevils' skills (server/install.sh links them into the agents' folders): only the links into its clone go.
  local link
  for link in "$HOME"/.claude/skills/* "$HOME"/.agents/skills/*; do
    [ -L "$link" ] || continue
    case $(readlink "$link") in "${clone:-$HOME/weevils}"/skills/*) rm -f "$link" ;; esac
  done
  ok "$(t un_bin)"

  # (Not on a Mac: the install never writes a crontab there, and reading it asks for a privacy permission.)
  if [ "$OS" != Darwin ] && command -v crontab >/dev/null && crontab -l 2>/dev/null | grep -q 'weevils-service\|weevils-update'; then
    { crontab -l 2>/dev/null | grep -v 'weevils-service\|weevils-update' || true; } | crontab - && ok "$(t un_cron)"
  fi

  if site_mine; then
    if [ "$(id -u)" = 0 ]; then sudo=''; elif command -v sudo >/dev/null; then sudo=sudo; else sudo=none; fi
    if [ "$sudo" = none ]; then warn "$(t un_caddy_sudo)"
    else
      $sudo rm -f "$site"
      if [ -f "$cf" ]; then
        $sudo sed -i '\#^[[:space:]]*import[[:space:]]\{1,\}/etc/caddy/weevils.caddy[[:space:]]*$#d' "$cf"
        # A Caddyfile left empty was the package's placeholder, replaced by ours: it comes back.
        if ! grep -q '[^[:space:]]' "$cf" && [ -f "$cf.bak-weevils" ]; then $sudo cp -p "$cf.bak-weevils" "$cf"; fi
      fi
      if [ -d /run/systemd/system ] && systemctl is-active --quiet caddy 2>/dev/null; then $sudo systemctl reload caddy >/dev/null 2>&1 || true
      elif command -v caddy >/dev/null; then $sudo caddy reload --config "$cf" --adapter caddyfile >/dev/null 2>&1 || true; fi
      ok "$(t un_caddy)"
    fi
  fi

  # What weevils left beside its own folders: the install log (it once held the access code), its private cache
  # (~/.cache/weevils: scratch folders of its model calls), and Claude Code's trust for weevils' own folders
  # (weevboss's, automations'), in ~/.claude.json.
  [ ! -f "$HOME/weevils-install.log" ] || [ ! -O "$HOME/weevils-install.log" ] || rm -f "$HOME/weevils-install.log"
  rm -rf "$HOME/.cache/weevils"
  untrust_own "$HOME/.local/share/weevils"

  if [ "$PURGE" = 1 ]; then
    rm -rf "$CONF_DIR" "$HOME/.local/share/weevils"
    # The settings as they were before weevils (kept once by server/install.sh), and Claude Code's own records of
    # weevils' folders (weevboss's conversations): weevils' too.
    rm -f "$settings.bak-weevils"
    local enc
    enc=$(printf '%s' "$HOME/.local/share/weevils" | sed 's/[^A-Za-z0-9]/-/g')
    for d in "$HOME/.claude/projects/$enc" "$HOME/.claude/projects/$enc"-*; do [ ! -d "$d" ] || rm -rf "$d"; done
    # The keys of computers plugged in from weevboss's line (server/join.ts wrote them, each tagged weevils-join:<id>).
    local ak="$HOME/.ssh/authorized_keys"
    if [ -f "$ak" ] && grep -q ' weevils-join:[a-z0-9-]*$' "$ak"; then
      { grep -v ' weevils-join:[a-z0-9-]*$' "$ak" || true; } >"$ak.weevils.tmp" && chmod 600 "$ak.weevils.tmp" && mv "$ak.weevils.tmp" "$ak"
    fi
    # A computer plugged in from a line (server/join.sh): its weevils key and the main machine's alias in ~/.ssh/config.
    rm -f "$HOME/.ssh/weevils_ed25519" "$HOME/.ssh/weevils_ed25519.pub"
    local sc="$HOME/.ssh/config"
    if [ -f "$sc" ] && grep -qx '# weevils (join.sh): the main machine' "$sc"; then
      awk '/^# weevils \(join\.sh\): the main machine$/ { skip = 1; next }
        skip == 1 && /^Host / { skip = 2; next }
        skip == 2 && /^[[:space:]]+[^[:space:]]/ { next }
        { skip = 0; print }' "$sc" >"$sc.weevils.tmp" && chmod 600 "$sc.weevils.tmp" && mv "$sc.weevils.tmp" "$sc"
    fi
    ok "$(t un_purged)"
  else info "$(t un_kept)"; fi
  [ -z "$clone" ] || info "$(t un_clone) $clone"
  info "$(t un_tmux)"
  step "$(t un_done)"
}

main() {
  [ -z "${HELP:-}" ] || { echo "$(t usage)"; exit 0; }
  [ -z "$BAD_VAL" ] || { echo "$(t bad_opt) $BAD_VAL" >&2; BAD=1; }
  [ -z "${BAD:-}" ] || { echo "$(t usage)" >&2; summary failed "$(t usage)"; exit 2; }
  if [ "$UNINSTALL" = 1 ]; then printf '%s weevils %s\n' "$Y$B" "$R"; uninstall; exit 0; fi
  printf '%s weevils %s %s\n' "$Y$B" "$R" "$(t title)"
  # An Intel Mac without tmux: Homebrew has no ready-made tmux for it any more and builds it (and its build tools, cmake
  # among them) from source: still compiling after 50 minutes on GitHub's Intel Macs (2026-12-08), so « an hour or
  # more ». Said at the start, so nobody thinks it is stuck (the owner's choice, 2026-12-07). Under Rosetta the line has
  # already moved to the native architecture above, so x86_64 here is a real Intel Mac.
  if [ "$OS" = Darwin ] && [ "$(uname -m)" = x86_64 ] && ! command -v tmux >/dev/null 2>&1 && [ ! -x /usr/local/bin/tmux ]; then warn "$(t mac_intel_slow)"; fi
  # Any step that fails on the way (set -e) is said like die says it: what stopped, and the command to run again.
  # ERR only notes the failing command (errtrace: inside functions too); it changes nothing to what stops the script.
  set -o errtrace
  # A command run through quiet is named as it ran; a function's own 'return' leaves the word to its caller.
  trap 'case $BASH_COMMAND in "quiet "*) FAIL_AT="$QUIET_CMD (~/.cache/weevils/step.log)" ;; "return "*) ;; *) FAIL_AT=$BASH_COMMAND ;; esac' ERR
  # Run by join.sh (WEEVILS_FAIL_FILE), the way to try again is a new line from weevboss, which join.sh says.
  # A person gets no retry command (their line, pasted again, is it); an agent gets the exact one.
  trap 'rc=$?; [ "$rc" = 0 ] || { [ -n "$FAIL_WHY" ] || FAIL_WHY=$(fail_step "$rc"); [ -n "$FAIL_FIX" ] || [ -n "${WEEVILS_FAIL_FILE:-}" ] || [ "$AGENT" = 0 ] || FAIL_FIX=$(retry_cmd); fail_report; }' EXIT
  check_system
  get_source
  configure
  build
  if [ "$FLEET_JOIN" = 1 ]; then
    local result=0
    WEEVILS_PROJECTS="$("$DIR/server/weevils-service" config get WEEVILS_PROJECTS)" node "$DIR/server/lead-vault.ts" join "$MACHINE" "${WEEVILS_JOIN_REQUEST:-}" || result=$?
    if [ "$result" = 3 ]; then
      if [ "$L" = fr ]; then info "Certains projets attendent la connexion GitHub sur cet ordinateur."
      else info "Some projects need GitHub sign-in on this computer."; fi
    elif [ "$result" != 0 ]; then die "$(t step_failed) GitHub"; fi
  fi
  service
  https
  finish
}

main
}

# Everything above is one function definition: nothing runs before the whole script is downloaded and parsed.
_weevils_install
