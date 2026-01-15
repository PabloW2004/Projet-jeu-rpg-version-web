const player = document.getElementById("player");
const PLAYER_WIDTH = 64;
const PLAYER_HEIGHT = 64; 
let mapWidth = 1024;
let mapHeight = 1536;

let positionX = (mapWidth - PLAYER_WIDTH) / 2;
let positionY = mapHeight - PLAYER_HEIGHT - 50; // 50px du bas pour le sol
let dégatsbase = 10; // Valeur des dégâts de base
let gameOver = false;

player.style.left = positionX + "px";
player.style.top = positionY + "px";

let speedAttaque = 2
let defense = 20
let luck = 1
let strong = 5

let playerCoins = 0;

const speed = 5;
const keys = {};
let lastDirection = "down";
let lastIdleImage = "images/aventurier vue de face.png";
let attackTimeout = null;
let lastAttackTime = 0;
let peutAttaquer = true;

document.addEventListener("keydown", (e) => {
    keys[e.key] = true;
});

document.addEventListener("keyup", (e) => {
    keys[e.key] = false;
});

const collisionCanvas = document.getElementById("collision");
const collisionCtx = collisionCanvas.getContext("2d");
const collisionImg = new Image();
collisionImg.src = "donjon/collision-canvas-v2.png"; // ← adapte ce nom si besoin
collisionImg.onload = () => {
    collisionCtx.drawImage(collisionImg, 0, 0);
    console.log("Collision canvas loaded", collisionImg.width, collisionImg.height);
};

function isWalkable(x, y, w = PLAYER_WIDTH, h = PLAYER_HEIGHT) {
    if (!isFinite(x) || !isFinite(y)) return false;
    const px = Math.floor(x + w / 2);
    const py = Math.floor(y + h / 2);
    if (!isFinite(px) || !isFinite(py)) return false;
    const data = collisionCtx.getImageData(px, py, 1, 1).data;
    return data[0] > 200 && data[1] > 200 && data[2] > 200;
}

function centerCameraOnPlayer() {
    const container = document.getElementById("game-container");
    const mapInner = document.getElementById("map-inner");
    const containerWidth = container.offsetWidth;
    const containerHeight = container.offsetHeight;
    const playerWidth = PLAYER_WIDTH;
    const playerHeight = PLAYER_HEIGHT;

    // Centre la caméra sur le personnage
    let cameraX = positionX + playerWidth / 2 - containerWidth / 2;
    let cameraY = positionY + playerHeight / 2 - containerHeight / 2;

    // Empêche la caméra de sortir de la map
    cameraX = Math.max(0, Math.min(cameraX, 1024 - containerWidth));
    cameraY = Math.max(0, Math.min(cameraY, 1536 - containerHeight));

    mapInner.style.left = -cameraX + "px";
    mapInner.style.top = -cameraY + "px";
}
let playerPv = 100, playerPvMax = 100;
let playerMana = 50, playerManaMax = 50;

function updatePlayerStatsUI() {
    const hpFill = document.getElementById("player-hp-fill");
    const manaFill = document.getElementById("player-mana-fill");
    // Largeur max = 250px (adapte si besoin)
    hpFill.style.width = (107 * (playerPv / playerPvMax)) + "px";
    manaFill.style.width = (107 * (playerMana / playerManaMax)) + "px";
}

// Appelle cette fonction pour mettre à jour les barres de PV et de mana
updatePlayerStatsUI();

function updatePlayerHpBarRightToLeft() {
    const hpFill = document.getElementById("player-hp-fill");
    const ratio = Math.max(0, Math.min(1, playerPv / playerPvMax)); // clamp entre 0 et 1
    hpFill.style.transformOrigin = "left"; // ou "right" selon le sens voulu
    hpFill.style.transform = `scaleX(${ratio})`;
    // NE PAS toucher à style.width ici !
}

function updatePlayerStatsFromEquipments() {
    // Valeurs de base
    let baseStrong = 5;
    let baseSpeed = 2;
    let baseDefense = 20;
    let baseLuck = 1;

    // Réinitialise les stats
    strong = baseStrong;
    speedAttaque = baseSpeed;
    defense = baseDefense;
    luck = baseLuck;

    // Pour chaque slot spécial, ajoute les bonus de l'équipement s'il y en a un
    const slotTypeMap = {
        "slot-helmet": "casque",
        "slot-weapon": "arme",
        "slot-armor": "armure",
        "slot-shield": "bouclier",
        "slot-ring": "anneau",
        "slot-boots": "bottes"
    };

    Object.keys(slotTypeMap).forEach(slotId => {
        const slot = document.getElementById(slotId);
        if (slot && slot.children.length > 0) {
            const equipImg = slot.children[0];
            if (equipImg.__equipRef) {
                const equip = equipImg.__equipRef;
                strong += equip.strong || 0;
                speedAttaque += equip.speed || 0;
                defense += equip.defense || 0;
                luck += equip.luck || 0;
            }
        }
    });
}

function inventary() {
    const overlay = document.getElementById("inventary-overlay");
    overlay.classList.toggle("open");
}
updatePlayerHpBarRightToLeft();

class Equipement {
    constructor(options) {
        this.nom = options.nom || "Équipement";
        this.type = options.type || "arme"; // arme, armure, accessoire, etc.
        this.imgSrc = options.imgSrc || "images/equipement_default.png";
        this.strong = options.strong || 0;
        this.speed = options.speed || 0;
        this.defense = options.defense || 0;
        this.luck = options.luck || 0;

        // Création de l'image DOM (optionnel, pour affichage direct)
        this.img = document.createElement("img");
        this.img.src = this.imgSrc;
        this.img.alt = this.nom;
        this.img.className = "equipement-img";
        this.img.style.width = "48px";
        this.img.style.height = "48px";
        this.img.__equipRef = this; // Référence à l'objet Equipement
    }
}

class Monstre {
    constructor(options) {
        this.type = options.type || "squelette";
        this.x = options.x;
        this.y = options.y;
        this.pv = options.pv || 100;
        this.maxPv = options.maxPv || 100;
        this.attack = options.attack || 10;
        this.defense = options.defense || 5;
        this.level = options.level || 1;
        this.speed = options.speed;
        this.followDistance = options.followDistance || 250;
        this.stopDistance = options.stopDistance || 40;
        this.randomMoveTimer = 0;
        this.targetX = this.x;
        this.targetY = this.y;
        this.lastAngle = 0;
        this.mode = "idle"; // "idle" (aléatoire) ou "follow" (poursuite)
        this.difficulty = options.difficulty || 1;

        // Crée l'image du monstre
        this.img = document.createElement("img");
        this.img.src = options.imgFace || "monstre/squelette/squelette vue de face.png";
        this.img.id = options.id || "";
        this.img.style.position = "absolute";
        this.img.style.left = this.x + "px";
        this.img.style.top = this.y + "px";
        this.img.style.zIndex = 2;
        document.getElementById("map-inner").appendChild(this.img);

        // Crée la barre de PV
        this.hpBar = document.createElement("img");
        this.hpBar.src = options.hpBar || "monstre/squelette/bar de pv squelette.png";
        this.hpBar.style.position = "absolute";
        this.hpBar.style.zIndex = 1000;
        document.getElementById("map-inner").appendChild(this.hpBar);

        // Crée la barre de PV rouge (dynamique)
        this.hpBarRed = document.createElement("div");
        this.hpBarRed.style.position = "absolute";
        this.hpBarRed.style.height = "8px";
        this.hpBarRed.style.background = "red";
        this.hpBarRed.style.zIndex = 999;
        this.hpBarRed.style.borderRadius = "4px";
        document.getElementById("map-inner").appendChild(this.hpBarRed);

        // Images pour les directions (adapte selon ton bestiaire)
        this.images = options.images || {
            face: "monstre/squelette/squelette vue de face.png",
            dos: "monstre/squelette/squelette vue de dos.png",
            gauche: "monstre/squelette/squelette vue de coté gauche.png",
            droite: "monstre/squelette/squelette vue de coté droite.png",
            face45g: "monstre/squelette/squelette vue de face 45° gauche.png",
            face45d: "monstre/squelette/squelette vue de face 45° droite.png",
            dos45g: "monstre/squelette/squelette vue de dos 45° gauche.png",
            dos45d: "monstre/squelette/squelette vue de dos 45° droite.png"
        };

        this.attackImages = options.attackImages || {
            face: "monstre/squelette/attaque/vue de face.png",
            dos: "monstre/squelette/attaque/vue de dos.png",
            gauche: "monstre/squelette/attaque/vue de droite.png",
            droite: "monstre/squelette/attaque/vue de gauche.png",
            face45g: "monstre/squelette/attaque/vue de droite.png",
            face45d: "monstre/squelette/attaque/vue de gauche.png",
            dos45g: "monstre/squelette/attaque/vue de dos.png",
            dos45d: "monstre/squelette/attaque/vue de dos.png"
        };

        this.attackSpeed = options.attackSpeed || 1000; // en ms, par défaut 1 attaque/sec
        this.lastAttackTime = 0;
        this.isAttacking = false;
        this.degats = options.degats || 10; // dégâts infligés par le monstre

        this.lastUnblockedX = this.x;
        this.lastUnblockedY = this.y;
        this.blockedTimer = 0;
    }

    update(playerX, playerY, playerW, playerH) {
        // Calcul de la distance joueur-monstre
        const dx = (playerX + playerW / 2) - (this.x + this.img.offsetWidth / 2);
        const dy = (playerY + playerH / 2) - (this.y + this.img.offsetHeight / 2);
        const distance = Math.sqrt(dx * dx + dy * dy);

        let targetX, targetY, angle;

        if (distance < this.stopDistance) {
            targetX = this.x;
            targetY = this.y;
            // Garde la dernière direction connue
            if (typeof this.lastAngle !== "number") {
                this.lastAngle = 0;
            }
            this.mode = "idle";
        } else if (distance < this.followDistance) {
            targetX = playerX;
            targetY = playerY;
            angle = Math.atan2(dy, dx);
            this.lastAngle = angle;
            this.mode = "follow";
        } else {
            // Mouvement aléatoire
            this.mode = "idle";
            if (!this.targetX || Math.hypot(this.targetX - this.x, this.targetY - this.y) < 10) {
                let essais = 0;
                let found = false;
                while (essais < 30 && !found) {
                    const rx = Math.random() * (mapWidth - this.img.offsetWidth);
                    const ry = Math.random() * (mapHeight - this.img.offsetHeight);
                    if (isWalkable(rx, ry, this.img.offsetWidth, this.img.offsetHeight)) {
                        this.targetX = rx;
                        this.targetY = ry;
                        this.lastAngle = Math.atan2(ry - this.y, rx - this.x);
                        found = true;
                    }
                    essais++;
                }
            }
            // --- Mouvement aléatoire simple ---
            if (this.mode === "idle") {
                const idleSpeed = this.speed * 0.4;

                // Pause aléatoire
                if (this.isIdlePaused) {
                    this.randomMoveTimer--;
                    if (this.randomMoveTimer <= 0) {
                        this.isIdlePaused = false;
                    }
                    // Ne bouge pas pendant la pause
                    return;
                }

                // Si timer fini ou cible atteinte ou bloqué, choisis une nouvelle direction ou pause
                const distToTarget = Math.hypot(this.targetX - this.x, this.targetY - this.y);
                let blocked = false;
                // Anticipe la collision sur 2 pas
                for (let i = 1; i <= 2; i++) {
                    const testX = this.x + Math.cos(this.lastAngle) * idleSpeed * i;
                    const testY = this.y + Math.sin(this.lastAngle) * idleSpeed * i;
                    if (!isWalkable(testX, testY, this.img.offsetWidth, this.img.offsetHeight)) {
                        blocked = true;
                        break;
                    }
                }

                if (this.randomMoveTimer <= 0 || distToTarget < 10 || blocked) {
                    // 20% de chance de faire une pause
                    if (Math.random() < 0.2) {
                        this.isIdlePaused = true;
                        this.randomMoveTimer = 60 + Math.random() * 60; // 1 à 2 secondes
                        this.targetX = this.x;
                        this.targetY = this.y;
                        return;
                    }
                    // Sinon, choisis une direction aléatoire
                    let essais = 0;
                    let found = false;
                    while (essais < 20 && !found) {
                        const angle = Math.random() * 2 * Math.PI;
                        const testX = this.x + Math.cos(angle) * 40;
                        const testY = this.y + Math.sin(angle) * 40;
                        if (isWalkable(testX, testY, this.img.offsetWidth, this.img.offsetHeight)) {
                            this.targetX = this.x + Math.cos(angle) * (60 + Math.random() * 80);
                            this.targetY = this.y + Math.sin(angle) * (60 + Math.random() * 80);
                            this.lastAngle = angle;
                            this.randomMoveTimer = 40 + Math.random() * 60; // 0.7 à 1.7s de déplacement
                            found = true;
                        }
                        essais++;
                    }
                    // Si aucune direction trouvée, reste sur place et retente bientôt
                    if (!found) {
                        this.isIdlePaused = true;
                        this.randomMoveTimer = 30 + Math.random() * 30;
                        this.targetX = this.x;
                        this.targetY = this.y;
                        return;
                    }
                } else {
                    this.randomMoveTimer--;
                }

                // Déplacement lent
                let nextX = this.x + Math.cos(this.lastAngle) * idleSpeed;
                let nextY = this.y + Math.sin(this.lastAngle) * idleSpeed;
                nextX = Math.max(0, Math.min(nextX, mapWidth - this.img.offsetWidth));
                nextY = Math.max(0, Math.min(nextY, mapHeight - this.img.offsetHeight));
                if (isWalkable(nextX, nextY, this.img.offsetWidth, this.img.offsetHeight)) {
                    this.x = nextX;
                    this.y = nextY;
                }
            }
        }

        if (distance < this.stopDistance && this.lastAngle !== undefined) {
            angle = this.lastAngle;
        }

        // Déplacement
        let nextX = this.x;
        let nextY = this.y;
        if (distance >= this.stopDistance && typeof angle === "number" && isFinite(angle)) {
            nextX = this.x + Math.cos(angle) * this.speed;
            nextY = this.y + Math.sin(angle) * this.speed;
        }

        // Limites
        nextX = Math.max(0, Math.min(nextX, mapWidth - this.img.offsetWidth));
        nextY = Math.max(0, Math.min(nextY, mapHeight - this.img.offsetHeight));

        // Collision
        if (typeof isWalkable === "function" && isWalkable(nextX, nextY, this.img.offsetWidth, this.img.offsetHeight)) {
            this.x = nextX;
            this.y = nextY;
        } else if (this.mode === "idle") {
            // Si bloqué, tente de se dégager dans les 180° derrière lui
            let essais = 0;
            let degagementTrouve = false;
            while (essais < 20 && !degagementTrouve) {
                // Angle opposé ±90° (donc 180° derrière la direction actuelle)
                const baseAngle = this.lastAngle + Math.PI; // direction opposée
                const randomOffset = (Math.random() - 0.5) * Math.PI; // ±90°
                const newAngle = baseAngle + randomOffset;
                const testX = this.x + Math.cos(newAngle) * this.speed;
                const testY = this.y + Math.sin(newAngle) * this.speed;
                if (isWalkable(testX, testY, this.img.offsetWidth, this.img.offsetHeight)) {
                    // Nouvelle cible à 100px dans cette direction
                    this.targetX = this.x + Math.cos(newAngle) * 100;
                    this.targetY = this.y + Math.sin(newAngle) * 100;
                    this.lastAngle = newAngle;
                    this.randomMoveTimer = 60 + Math.random() * 120;
                    degagementTrouve = true;
                }
                essais++;
            }
            // Si toujours bloqué après 20 essais, ne bouge pas ce tour-ci (il réessaiera au prochain update)
        }
        if (this.mode === "idle") {
            if (Math.abs(this.x - this.lastUnblockedX) < 2 && Math.abs(this.y - this.lastUnblockedY) < 2) {
                this.blockedTimer += 1;
                if (this.blockedTimer > 30) { // 30 frames ≈ 0.5s à 60fps
                    // Forcer un changement de direction dans les 180° derrière lui
                    let essais = 0;
                    let degagementTrouve = false;
                    while (essais < 20 && !degagementTrouve) {
                        const baseAngle = this.lastAngle + Math.PI;
                        const randomOffset = (Math.random() - 0.5) * Math.PI;
                        const newAngle = baseAngle + randomOffset;
                        const testX = this.x + Math.cos(newAngle) * this.speed;
                        const testY = this.y + Math.sin(newAngle) * this.speed;
                        if (isWalkable(testX, testY, this.img.offsetWidth, this.img.offsetHeight)) {
                            this.targetX = this.x + Math.cos(newAngle) * 100;
                            this.targetY = this.y + Math.sin(newAngle) * 100;
                            this.lastAngle = newAngle;
                            this.randomMoveTimer = 60 + Math.random() * 120;
                            degagementTrouve = true;
                        }
                        essais++;
                    }
                    this.blockedTimer = 0;
                    this.lastUnblockedX = this.x;
                    this.lastUnblockedY = this.y;
                }
            } else {
                this.blockedTimer = 0;
                this.lastUnblockedX = this.x;
                this.lastUnblockedY = this.y;
            }
        }
        // Juste avant la section "Animation direction"
        if (this.mode === "idle") {
            angle = this.lastAngle;
        }
        // Animation direction
        if (!this.isAttacking) {
            const deg = angle * 180 / Math.PI;
            if (deg >= -22.5 && deg < 22.5) {
                this.img.src = this.images.droite;
            } else if (deg >= 22.5 && deg < 67.5) {
                this.img.src = this.images.face45g;
            } else if (deg >= 67.5 && deg < 112.5) {
                this.img.src = this.images.face;
            } else if (deg >= 112.5 && deg < 157.5) {
                this.img.src = this.images.face45d;
            } else if (deg >= 157.5 || deg < -157.5) {
                this.img.src = this.images.gauche;
            } else if (deg >= -157.5 && deg < -112.5) {
                this.img.src = this.images.dos45g;
            } else if (deg >= -112.5 && deg < -67.5) {
                this.img.src = this.images.dos;
            } else if (deg >= -67.5 && deg < -22.5) {
                this.img.src = this.images.dos45d;
            }
        }

        // Positionne le monstre et sa barre de PV
        this.img.style.left = this.x + "px";
        this.img.style.top = this.y + "px";
        this.hpBar.style.left = (this.x + this.img.offsetWidth / 2 - this.hpBar.offsetWidth / 2) + "px";
        this.hpBar.style.top = (this.y - this.hpBar.offsetHeight + 10) + "px";
        // Positionne la barre de PV rouge alignée à gauche de la barre graphique
        const barWidth = (this.hpBar.offsetWidth || 50) * 0.6; // Largeur de la barre de PV rouge
        const barHeight = 8;
        const pvRatio = this.pv / this.maxPv;
        const barLeft = this.x + this.img.offsetWidth / 2 - barWidth / 2;

        this.hpBarRed.style.width = (barWidth * pvRatio) + "px";
        this.hpBarRed.style.left = barLeft + "px";
        this.hpBarRed.style.top = (this.y - this.hpBar.offsetHeight + 10 + (this.hpBar.offsetHeight - barHeight) / 2) + "px";
    }

    subirDegats(valeur) {
        this.pv -= valeur;
        if (this.pv < 0) this.pv = 0;
        if (this.pv === 0) {
            this.disparaitre();
        }
        // Optionnel : autres effets
    }

    disparaitre() {
        // Marque le monstre comme retiré immédiatement
        this.retiré = true;

        // Désactive le déplacement et l'attaque
        this.speed = 0;

        // Annule le timeout d'attaque si en cours
        if (this.attackTimeout) {
            clearTimeout(this.attackTimeout);
            this.attackTimeout = null;
        }
        this.isAttacking = false;

        // Effet fondu sur l'image et la barre de PV
        this.img.style.transition = "opacity 1s";
        this.hpBar.style.transition = "opacity 1s";
        this.hpBarRed.style.transition = "opacity 1s";
        this.img.style.opacity = "0";
        this.hpBar.style.opacity = "0";
        this.hpBarRed.style.opacity = "0";

        // --- LOOT PROJECTION ---
        // Centre du monstre
        const centerX = this.x + (this.img.offsetWidth || 64) / 2;
        const centerY = this.y + (this.img.offsetHeight || 64) / 2;

        // --- Projection d'une arme (système de chance selon difficulté) ---
        // Plus la difficulté est haute, plus la chance d'avoir une arme rare augmente
        let arme = null;
        const luck = Math.random();
        if (luck < 0.2 + this.difficulty * 0.1) { // 30% à 70% de chance selon difficulté
            arme = getRandomWeapon(this.difficulty);
        }
        if (!this.lootImgs) this.lootImgs = [];
        if (arme) {
            const img = document.createElement("img");
            img.src = arme.imgSrc;
            img.style.position = "absolute";
            img.style.left = (centerX - 16) + "px";
            img.style.top = (centerY - 16) + "px";
            img.style.width = "32px";
            img.style.height = "32px";
            img.style.opacity = "0";
            img.style.transition = "opacity 0.2s";
            img.style.zIndex = 9999;
            this.lootImgs.push(img);
            document.getElementById("map-inner").appendChild(img);
            setTimeout(() => { img.style.opacity = "1"; }, 10);
            setTimeout(() => {
                ejectRewardFromCoffre({ x: this.x, y: this.y, img: this.img, width: 64, height: 64 }, img, 60);
            }, 200);
            // Pour ramassage, tu peux gérer comme pour les coffres (rewardImg/rewardWeapon temporaire ou système global)
            // Ici, tu peux aussi créer un objet Reward comme pour les coffres si tu veux
        }

        // --- Projection de pièces (système de chance selon difficulté) ---
        if (!window.pieces) window.pieces = [];
        // 1 à 3 pièces, plus la difficulté est haute, plus il y en a
        const nbPieces = Math.floor(Math.random() * (this.difficulty + 1)); // 0 à difficulté pièces
        for (let i = 0; i < nbPieces; i++) {
            const pieceStartX = centerX - 8;
            const pieceStartY = centerY - 8;
            const piece = new Piece(
                pieceStartX, pieceStartY,
                { imgSrc: "élément de jeu/coin.png", width: 16, height: 16 }
            );
            this.lootImgs.push(piece.img);
            window.pieces.push(piece);
            setTimeout(() => {
                ejectRewardFromCoffre({ x: this.x, y: this.y, img: this.img, width: 64, height: 64 }, piece.img, 60 + Math.random() * 30);
            }, 200 + i * 80);
        }

        // Supprime les éléments du DOM après le fondu
        setTimeout(() => {
            if (this.img.parentNode) this.img.parentNode.removeChild(this.img);
            if (this.hpBar.parentNode) this.hpBar.parentNode.removeChild(this.hpBar);
            if (this.hpBarRed.parentNode) this.hpBarRed.parentNode.removeChild(this.hpBarRed);
        }, 1000);
    }
    
    attaquer(playerX, playerY, playerW, playerH) {
        if (this.retiré) return; // sécurité
        // Vérifie la distance
        const dx = (playerX + playerW / 2) - (this.x + this.img.offsetWidth / 2);
        const dy = (playerY + playerH / 2) - (this.y + this.img.offsetHeight / 2);
        const distance = Math.sqrt(dx * dx + dy * dy);
        const seuilAttaque = 50; // Distance pour attaquer
        
        this.lastAngle = Math.atan2(dy, dx);

        const now = Date.now();
        if (distance < seuilAttaque && now - this.lastAttackTime > this.attackSpeed) {
            this.isAttacking = true;
            this.lastAttackTime = now;

            // Affiche l'image d'attaque selon la dernière direction
            let imgAttaque = this.attackImages.face;
            const deg = this.lastAngle * 180 / Math.PI;
            if (deg >= -22.5 && deg < 22.5) {
                imgAttaque = this.attackImages.droite;
            } else if (deg >= 22.5 && deg < 67.5) {
                imgAttaque = this.attackImages.face45g;
            } else if (deg >= 67.5 && deg < 112.5) {
                imgAttaque = this.attackImages.face;
            } else if (deg >= 112.5 && deg < 157.5) {
                imgAttaque = this.attackImages.face45d;
            } else if (deg >= 157.5 || deg < -157.5) {
                imgAttaque = this.attackImages.gauche;
            } else if (deg >= -67.5 && deg < -22.5) {
                imgAttaque = this.attackImages.dos45g;
            } else if (deg >= -112.5 && deg < -67.5) {
                imgAttaque = this.attackImages.dos;
            } else if (deg >= -157.5 && deg < -112.5) {
                imgAttaque = this.attackImages.dos45d;
            }
            this.img.src = imgAttaque;

            // Inflige les dégâts au joueur si dans la bonne direction
            this.infligerDegatsAuJoueur(playerX, playerY, playerW, playerH);

            // Utilise une propriété pour stocker le timeout
            this.attackTimeout = setTimeout(() => {
                this.isAttacking = false;
                // Remet l'image normale selon la direction
                const deg = this.lastAngle * 180 / Math.PI;
                if (deg >= -22.5 && deg < 22.5) {
                    this.img.src = this.images.droite;
                } else if (deg >= 22.5 && deg < 67.5) {
                    this.img.src = this.images.face45g;
                } else if (deg >= 67.5 && deg < 112.5) {
                    this.img.src = this.images.face;
                } else if (deg >= 112.5 && deg < 157.5) {
                    this.img.src = this.images.face45d;
                } else if (deg >= 157.5 || deg < -157.5) {
                    this.img.src = this.images.gauche;
                } else if (deg >= -157.5 && deg < -112.5) {
                    this.img.src = this.images.dos45g;
                } else if (deg >= -112.5 && deg < -67.5) {
                    this.img.src = this.images.dos;
                } else if (deg >= -67.5 && deg < -22.5) {
                    this.img.src = this.images.dos45d;
                }
            }, 1000); // Durée de l'animation d'attaque (1 seconde)
        }
    }

    infligerDegatsAuJoueur(playerX, playerY, playerW, playerH) {
        // Calcul du centre du joueur et du squelette
        const playerCenterX = playerX + playerW / 2;
        const playerCenterY = playerY + playerH / 2;
        const skeletonCenterX = this.x + (this.img.offsetWidth || playerW) / 2;
        const skeletonCenterY = this.y + (this.img.offsetHeight || playerH) / 2;

        // Vecteur du squelette vers le joueur
        const dx = playerCenterX - skeletonCenterX;
        const dy = playerCenterY - skeletonCenterY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const seuilAttaque = 50; // Distance pour attaquer

        // Calcul de l'angle réel entre le squelette et le joueur
        const angleVersJoueur = Math.atan2(dy, dx); // [-PI, PI]
        // Angle de la direction d'attaque du squelette (déjà stocké dans this.lastAngle)
        const angleAttaque = this.lastAngle;

        // Calcul de la différence d'angle (en radians)
        let diff = angleVersJoueur - angleAttaque;
        // Ramène entre -PI et PI
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));

        // Tolérance d'angle (en radians) pour "être dans la bonne direction"
        const tolerance = Math.PI / 4; // 45°

        // Vérifie la distance ET la direction
        if (distance < seuilAttaque && Math.abs(diff) < tolerance) {
            // Enlève des PV au joueur
            // Réduction en pourcentage selon la défense (ex: 100 = 100% de réduction max)
            const reduction = Math.min(0.8, defense / 200); // max 80% de réduction
            const degatsRecus = Math.max(1, Math.round(this.degats * (1 - reduction)));
            playerPv -= degatsRecus;
            if (playerPv < 0) playerPv = 0;
            updatePlayerHpBarRightToLeft();
        }
    }
}

class Coffre {
    constructor(x, y, options = {}) {
        this.x = x;
        this.y = y;
        this.isOpen = false;
        this.imgClosed = options.imgClosed || "décoration/coffre.png";
        this.imgOpen = options.imgOpen || "décoration/coffre ouvert.png";
        this.width = options.width || 48;
        this.height = options.height || 48;

        // Création de l'image DOM
        this.img = document.createElement("img");
        this.img.src = this.imgClosed;
        this.img.style.position = "absolute";
        this.img.style.left = `${this.x}px`;
        this.img.style.top = `${this.y}px`;
        this.img.style.width = this.width + "px";
        this.img.style.height = this.height + "px";
        this.img.style.zIndex = 5;
        this.img.className = "coffre";

        document.getElementById("map-inner").appendChild(this.img);
    }

    update(playerX, playerY, playerW, playerH) {
        if (this.isOpen) return;
        // Calcul de la distance centre à centre
        const coffreCenterX = this.x + this.width / 2;
        const coffreCenterY = this.y + this.height / 2;
        const playerCenterX = playerX + playerW / 2;
        const playerCenterY = playerY + playerH / 2;
        const dx = coffreCenterX - playerCenterX;
        const dy = coffreCenterY - playerCenterY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // Proximité pour ouvrir (ajuste si besoin)
        this.canOpen = distance < 60;
        // Optionnel : effet visuel si proche
        this.img.style.filter = this.canOpen && !this.isOpen ? "brightness(1.2)" : "";
    }

    tryOpen() {
        if (this.canOpen && !this.isOpen) {
            this.isOpen = true;
            this.img.src = this.imgOpen;
            // Ici tu peux ajouter du code pour donner un objet à l'inventaire, etc.
            // Ajoute ceci :
            if (!this.rewardWeapon) {
                const weapon = getRandomWeapon();
                this.showReward(weapon);
            }
        }
    }

    showReward(weapon) {
    // Supprime l'ancien visuel si besoin
        let old = document.getElementById("coffre-reward");
        if (old) old.remove();

        const coffreCenterX = this.x + (this.img.offsetWidth || this.width) / 2;
        const coffreCenterY = this.y + (this.img.offsetHeight || this.height) / 2;
        const startX = coffreCenterX - 16; // 16 = moitié de la taille de l'équipement (32px)
        const startY = coffreCenterY - 16;

    // --- Projection de l'équipement ---
        const img = document.createElement("img");
        img.src = weapon.imgSrc;
        img.id = "coffre-reward";
        img.style.position = "absolute";
        img.style.left = startX + "px";
        img.style.top = startY + "px";
        img.style.width = "32px";
        img.style.height = "32px";
        img.style.opacity = "0";
        img.style.transition = "opacity 0.2s";
        img.style.zIndex = 9999;
        document.getElementById("map-inner").appendChild(img);

        setTimeout(() => { img.style.opacity = "1"; }, 10);

    // Animation d'éjection en arc de cercle
        setTimeout(() => {
            ejectRewardFromCoffre(this, img, 60);
        }, 200); // Laisse le fondu commencer avant l'animation

        // Stocke la récompense sur le coffre
        this.rewardWeapon = weapon;
        this.rewardImg = img;
        this.rewardTaken = false;
        this.rewardAvailableAt = Date.now() + 1000; // 1 seconde après l'ouverture

        // --- Projection animée des pièces ---
        // Système de chance : 0 à 3 pièces (ajuste les probabilités à ta convenance)
        const nbPieces = Math.random() < 0.5 ? 0 : (Math.random() < 0.7 ? 1 : (Math.random() < 0.5 ? 2 : 3));
        if (!window.pieces) window.pieces = [];
        for (let i = 0; i < nbPieces; i++) {
            // Position de départ = centre du coffre
            const pieceStartX = coffreCenterX - 8; // 8 = moitié de la taille de la pièce (16px)
            const pieceStartY = coffreCenterY - 8;
            const piece = new Piece(
                pieceStartX, pieceStartY,
                { imgSrc: "élément de jeu/coin.png", width: 16, height: 16 }
            );
            window.pieces.push(piece);

            // Animation d'éjection en arc de cercle (comme pour l'équipement)
            setTimeout(() => {
                ejectRewardFromCoffre(this, piece.img, 60 + Math.random() * 30);
            }, 200 + i * 80); // Décale un peu chaque pièce pour l'effet
        }
    }
}
// Ajoute après la classe Coffre
class Piece {
    constructor(x, y, options = {}) {
        this.x = x;
        this.y = y;
        this.imgSrc = options.imgSrc || "élément de jeu/coin.png"; // adapte le chemin si besoin
        this.width = options.width || 16;
        this.height = options.height || 16;
        this.collected = false;

        this.img = document.createElement("img");
        this.img.src = this.imgSrc;
        this.img.style.position = "absolute";
        this.img.style.left = `${this.x}px`;
        this.img.style.top = `${this.y}px`;
        this.img.style.width = this.width + "px";
        this.img.style.height = this.height + "px";
        this.img.style.zIndex = 10;
        this.img.className = "piece";
        document.getElementById("map-inner").appendChild(this.img);
    }

    update(playerX, playerY, playerW, playerH) {
        if (this.collected) return;
        // Calcul de la distance centre à centre
        const pieceCenterX = this.x + this.width / 2;
        const pieceCenterY = this.y + this.height / 2;
        const playerCenterX = playerX + playerW / 2;
        const playerCenterY = playerY + playerH / 2;
        const dx = pieceCenterX - playerCenterX;
        const dy = pieceCenterY - playerCenterY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        // Proximité pour ramasser (ajuste si besoin)
        this.canCollect = distance < 60;
        // Effet visuel si proche
        this.img.style.filter = this.canCollect && !this.collected ? "brightness(1.3)" : "";
    }

    collect() {
        if (this.collected) return;
        this.collected = true;
        this.img.style.transition = "opacity 0.3s";
        this.img.style.opacity = "0";
        setTimeout(() => {
            if (this.img.parentNode) this.img.parentNode.removeChild(this.img);
            if (skeleton.lootImgs) {
                skeleton.lootImgs = skeleton.lootImgs.filter(img => img !== this.img);
            }
        }, 300);
        playerCoins++;
    }
}
// Ajoute une propriété "rarity" à chaque arme
const epeecommune = new Equipement({
    nom: "Épée commune",
    type: "arme",
    imgSrc: "élément de menu/équipement/épé commune.png",
    strong: 5,
    speed: 2,
    defense: 0,
    luck: 0,
    rarity: "commun"
});
const epeerare = new Equipement({
    nom: "Épée rare",
    type: "arme",
    imgSrc: "élément de menu/équipement/épé rare.png",
    strong: 15,
    speed: 1.5,
    defense: 0,
    luck: 0,
    rarity: "rare"
});
const epeecourberare = new Equipement({
    nom: "Épée courbé rare",
    type: "arme",
    imgSrc: "élément de menu/équipement/épé courbé rare.png",
    strong: 10,
    speed: 2,
    defense: 0,
    luck: 0,
    rarity: "epique"
});
const epeeLegend = new Equipement({
    nom: "Épée légendaire",
    type: "arme",
    imgSrc: "élément de menu/équipement/épé légendaire.png",
    strong: 30,
    speed: 2,
    defense: 0,
    luck: 1,
    rarity: "legendaire"
});



const weapons = [
    { equip: epeecommune, weight: 60 },
    { equip: epeerare, weight: 25 },
    { equip: epeecourberare, weight: 10 },
    { equip: epeeLegend, weight: 5 }
];

function getRandomWeapon(difficulty = 1) {
    // Plus la difficulté est haute, plus la chance d'avoir une arme rare augmente
    let weights = weapons.map(w => w.weight);
    // Ex : augmente le poids des armes rares/épiques/légendaires selon la difficulté
    if (difficulty >= 2) weights[1] += 10 * (difficulty - 1); // rare
    if (difficulty >= 3) weights[2] += 10 * (difficulty - 2); // épique
    if (difficulty >= 4) weights[3] += 10 * (difficulty - 3); // légendaire

    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    let rand = Math.random() * totalWeight;
    for (let i = 0; i < weapons.length; i++) {
        if (rand < weights[i]) return weapons[i].equip;
        rand -= weights[i];
    }
    return weapons[0].equip; // fallback
}

function isSlotCompatible(equipementImg, slot) {
    // Récupère le type de l'équipement à partir de l'objet Equipement
    let type = null;
    // On suppose que chaque image a une propriété __equipRef pointant vers son objet Equipement
    if (equipementImg.__equipRef) {
        type = equipementImg.__equipRef.type;
    }
    // Slots spéciaux
    const slotTypeMap = {
        "slot-helmet": "casque",
        "slot-weapon": "arme",
        "slot-armor": "armure",
        "slot-shield": "bouclier",
        "slot-ring": "anneau",
        "slot-boots": "bottes"
    };
    // Slot classique : toujours compatible
    if (/^slot-\d+$/.test(slot.id)) return true;
    // Slot spécial : type doit correspondre
    if (slotTypeMap[slot.id]) {
        return type === slotTypeMap[slot.id];
    }
    // Par défaut, interdit
    return false;
}

const skeleton = new Monstre({
    x: (mapWidth - 64) / 2,
    y: 130,
    pv: 50,
    maxPv: 50,
    attack: 5,
    defense: 2,
    level: 1,
    followDistance: 300,
    stopDistance: 50,
    speed: speed * 0.8,
    imgFace: "monstre/squelette/squelette vue de face.png",
    hpBar: "monstre/squelette/bar de pv squelette.png",
    id: "skeleton",
    difficulty: 1,

    images: {
        face: "monstre/squelette/squelette vue de face.png",
        dos: "monstre/squelette/squelette vue de dos.png",
        gauche: "monstre/squelette/squelette vue de coté gauche.png",
        droite: "monstre/squelette/squelette vue de coté droite.png",
        face45g: "monstre/squelette/squelette vue de face 45° gauche.png",
        face45d: "monstre/squelette/squelette vue de face 45° droite.png",
        dos45g: "monstre/squelette/squelette vue de dos 45° gauche.png",
        dos45d: "monstre/squelette/squelette vue de dos 45° droite.png"
    },
    attackSpeed: 1200, // 1 attaque toutes les 1,2 secondes
    attackImages: {
        face: "monstre/squelette/attaque/vue de face.png",
        dos: "monstre/squelette/attaque/vue de dos.png",
        gauche: "monstre/squelette/attaque/vue de droite.png",
        droite: "monstre/squelette/attaque/vue de gauche.png",
        face45g: "monstre/squelette/attaque/vue de gauche.png",
        face45d: "monstre/squelette/attaque/vue de droite.png",
        dos45g: "monstre/squelette/attaque/vue de dos.png",
        dos45d: "monstre/squelette/attaque/vue de dos.png",
    },
    degats: 8, // dégâts du squelette
});

// Par exemple, place un coffre aux coordonnées (300, 400)
const coffre1 = new Coffre(300, 400);
// Tu peux en créer d'autres :
const coffre2 = new Coffre(600, 900);

function showGameOver() {
    gameOver = true;
    const overlay = document.getElementById("gameover-overlay");
    const bg = document.getElementById("gameover-bg");
    const img = document.getElementById("gameover-img");
    overlay.style.display = "block";
    setTimeout(() => {
        bg.style.opacity = "1";
        img.style.opacity = "1";
    }, 10);
}

// Appelle showGameOver() quand les PV du joueur atteignent 0
function checkGameOver() {
    if (playerPv <= 0 && !gameOver) {
        playerPv = 0;
        updatePlayerHpBarRightToLeft();
        showGameOver();
    }
}

let draggedEquip = null;
let originSlot = null;
let offsetX = 0, offsetY = 0;

function makeEquipementDraggable(equipementImg) {
    console.log("makeEquipementDraggable appelé pour", equipementImg);
    equipementImg.onmousedown = function(e) {
        console.log("mousedown sur équipement");
        if (e.button !== 0) return; // clic gauche uniquement
        draggedEquip = equipementImg;
        originSlot = equipementImg.parentElement;
        // Calcul du décalage souris/coin de l'image
        const rect = equipementImg.getBoundingClientRect();
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;
        equipementImg.style.pointerEvents = "none";
        equipementImg.style.zIndex = 99999;
        equipementImg.style.position = "fixed";
        equipementImg.style.left = (e.clientX - offsetX) + "px";
        equipementImg.style.top = (e.clientY - offsetY) + "px";
        document.body.appendChild(equipementImg);
        document.body.style.userSelect = "none";
    };
}

document.addEventListener("mousemove", function(e) {
    if (draggedEquip) {
        draggedEquip.style.left = (e.clientX - offsetX) + "px";
        draggedEquip.style.top = (e.clientY - offsetY) + "px";
    }
});

document.addEventListener("mouseup", function(e) {
    if (!draggedEquip) return;
    // Cherche le slot le plus proche sous la souris
    let closestSlot = null;
    let minDist = 99999;
    document.querySelectorAll('.slot').forEach(slot => {
        const rect = slot.getBoundingClientRect();
        const slotCenterX = rect.left + rect.width / 2;
        const slotCenterY = rect.top + rect.height / 2;
        const dist = Math.hypot(e.clientX - slotCenterX, e.clientY - slotCenterY);
        if (dist < minDist) {
            minDist = dist;
            closestSlot = slot;
        }
    });
    // Seuil de proximité (ex: 50px)
    if (closestSlot && minDist < 50 && closestSlot.children.length === 0 && isSlotCompatible(draggedEquip, closestSlot)) {
        closestSlot.appendChild(draggedEquip);
    } else {
        originSlot.appendChild(draggedEquip);
    }
    // Reset styles
    draggedEquip.style.position = "absolute";
    draggedEquip.style.left = "0";
    draggedEquip.style.top = "0";
    draggedEquip.style.zIndex = "";
    draggedEquip.style.pointerEvents = "";
    draggedEquip = null;
    originSlot = null;
    document.body.style.userSelect = "";

    updatePlayerStatsFromEquipments();
    updateInventoryStatsBars(); // pour mettre à jour l'affichage des barres
});

// Rends tous les équipements déjà présents déplaçables
document.querySelectorAll('.equipement-img').forEach(makeEquipementDraggable);

function ejectRewardFromCoffre(coffre, rewardImg, rayon = 60) {
    // Point de départ : centre du coffre
    const coffreCenterX = coffre.x + (coffre.img.offsetWidth || coffre.width) / 2;
    const coffreCenterY = coffre.y + (coffre.img.offsetHeight || coffre.height) / 2;
    const startX = coffreCenterX - 16; // 16 = moitié de la taille de l'équipement (32px)
    const startY = coffreCenterY - 16;

    // Angle aléatoire (en radians)
    const angle = Math.random() * 2 * Math.PI;
    // Position finale autour du coffre
    const endX = startX + Math.cos(angle) * rayon;
    const endY = startY + Math.sin(angle) * rayon;

    // Hauteur max de l'arc (plus grand = plus haut)
    const arcHeight = 40 + Math.random() * 20;

    // Animation fluide (durée en ms)
    const duration = 700 + Math.random() * 200;
    const startTime = performance.now();

    function animate(now) {
        const t = Math.min(1, (now - startTime) / duration);
        // Interpolation linéaire pour x et y
        const x = startX + (endX - startX) * t;
        // Arc de cercle (parabole)
        const y = startY + (endY - startY) * t - arcHeight * Math.sin(Math.PI * t);
        rewardImg.style.left = x + "px";
        rewardImg.style.top = y + "px";
        updatePerspectiveZIndex(); // ← Ajoute ceci pour recalculer la perspective à chaque frame
        if (t < 1) {
            requestAnimationFrame(animate);
        } else {
            // Fixe la position finale
            rewardImg.style.left = endX + "px";
            rewardImg.style.top = endY + "px";
            updatePerspectiveZIndex(); // Pour la position finale
        }
    }
    requestAnimationFrame(animate);
}

// Appelle cette fonction à la fin de updatePlayer()
function updatePlayer() {
    if (gameOver) return;
    let moved = false;

    let nextX = positionX;
    let nextY = positionY;

    // Diagonales
    if (keys["z"] && keys["d"]) {
        nextY -= speed;
        nextX += speed;
        player.src = "images/aventurier vue de dos 45° à droite.png";
        lastDirection = "up-right";
        lastImage = "images/aventurier vue de dos 45° à droite.png";
        moved = true;
    } else if (keys["z"] && keys["q"]) {
        nextY -= speed;
        nextX -= speed;
        player.src = "images/aventurier vue de dos 45° à gauche.png";
        lastDirection = "up-left";
        lastImage = "images/aventurier vue de dos 45° à gauche.png";
        moved = true;
    } else if (keys["s"] && keys["d"]) {
        nextY += speed;
        nextX += speed;
        player.src = "images/aventurier vue de face 45° à droite.png";
        lastDirection = "down-right";
        lastImage = "images/aventurier vue de face 45° à droite.png";
        moved = true;
    } else if (keys["s"] && keys["q"]) {
        nextY += speed;
        nextX -= speed;
        player.src = "images/aventurier vue de face 45° à gauche.png";
        lastDirection = "down-left";
        lastImage = "images/aventurier vue de face 45° à gauche.png";
        moved = true;
    } else if (keys["q"]) {
        nextX -= speed;
        player.src = "images/aventurier vue de coté droit.png";
        lastDirection = "left";
        lastImage = "images/aventurier vue de coté droit.png";
        moved = true;
    } else if (keys["d"]) {
        nextX += speed;
        player.src = "images/aventurier vue de coté gauche.png";
        lastDirection = "right";
        lastImage = "images/aventurier vue de coté gauche.png";
        moved = true;
    } else if (keys["z"]) {
        nextY -= speed;
        player.src = "images/aventurier vue de dos.png";
        lastDirection = "up";
        lastImage = "images/aventurier vue de dos.png";
        moved = true;
    } else if (keys["s"]) {
        nextY += speed;
        player.src = "images/aventurier vue de face.png";
        lastDirection = "down";
        lastImage = "images/aventurier vue de face.png";
        moved = true;
    }

    // Limites du terrain
    const viewWidth = 800;   // largeur de #game-container
    const viewHeight = 600;  // hauteur de #game-container

    // Calcule les limites dynamiques pour permettre d'aller jusqu'au bord
    const minX = 0;
    const maxX = mapWidth - PLAYER_WIDTH;
    const minY = 0;
    const maxY = mapHeight - PLAYER_HEIGHT;

    nextX = Math.max(minX, Math.min(nextX, maxX));
    nextY = Math.max(minY, Math.min(nextY, maxY));

    // Collision
    if (isWalkable(nextX, nextY)) {
        positionX = nextX;
        positionY = nextY;
    }

    player.style.left = positionX + "px";
    player.style.top = positionY + "px";
    centerCameraOnPlayer();

    skeleton.update(positionX, positionY, PLAYER_WIDTH, PLAYER_HEIGHT);
    skeleton.attaquer(positionX, positionY, PLAYER_WIDTH, PLAYER_HEIGHT);

    coffre1.update(positionX, positionY, PLAYER_WIDTH, PLAYER_HEIGHT);
    coffre2.update(positionX, positionY, PLAYER_WIDTH, PLAYER_HEIGHT);

    // Mise à jour des pièces
    if (window.pieces) {
        window.pieces.forEach(piece => piece.update(positionX, positionY, PLAYER_WIDTH, PLAYER_HEIGHT));
    }

    updatePerspectiveZIndex();
    checkGameOver();
    requestAnimationFrame(updatePlayer);
}

// Empêche le menu contextuel sur le clic droit
document.addEventListener("contextmenu", (e) => e.preventDefault());

function taper(event) {
    if (event.button === 2) { // bouton droit
        const now = Date.now();
        // 0.25s * speedAttaque (en ms)
        const minCooldown = 150; // ms (attaque la plus rapide possible)
        const maxCooldown = 600; // ms (attaque la plus lente possible)
        const maxSpeed = 10;
        const minSpeed = 3;      // stat min

        // Interpolation inverse : plus speedAttaque est haut, plus cooldown est court
        const cooldown = Math.max(150, 600 - (speedAttaque * 40)); // 600ms de base, -40ms par point de speedAttaque, min 150ms
        if (now - lastAttackTime < cooldown) return;
        lastAttackTime = now;

        if (attackTimeout) clearTimeout(attackTimeout);

        let attackImage;
        switch (lastDirection) {
            case "up":
                attackImage = "images/aventurier attaque vue de dos 45° gauche.png";
                break;
            case "down":
                attackImage = "images/aventurier attaque vue de face.png";
                break;
            case "left":
                attackImage = "images/aventurier attaque vue de coté droit.png";
                break;
            case "right":
                attackImage = "images/aventurier attaque vue de coté gauche.png";
                break;
            case "up-right":
                attackImage = "images/aventurier attaque vue de dos 45° gauche.png";
                break;
            case "up-left":
                attackImage = "images/aventurier attaque vue de dos 45° droite.png";
                break;
            case "down-right":
                attackImage = "images/aventurier attaque vue de face 45° droite.png";
                break;
            case "down-left":
                attackImage = "images/aventurier attaque vue de face 45° gauche.png";
                break;
            default:
                attackImage = "images/aventurier attaque vue de face.png";
        }
        player.src = attackImage;
        console.log("attaque !", lastDirection);

        // --- DÉGÂTS SUR LE MONSTRE ---
        // Calcul de la distance entre le joueur et le monstre
        const dx = (skeleton.x + skeleton.img.offsetWidth / 2) - (positionX + PLAYER_WIDTH / 2);
        const dy = (skeleton.y + skeleton.img.offsetHeight / 2) - (positionY + PLAYER_HEIGHT / 2);
        const distance = Math.sqrt(dx * dx + dy * dy);

        console.log("dx:", dx, "dy:", dy, "lastDirection:", lastDirection);
        // Seuil de proximité pour toucher le monstre (ex: 80 pixels)
        const seuilProximite = 80;

        // Vérifie la direction de l'attaque
        let attaqueDansLaBonneDirection = false;
        switch (lastDirection) {
            case "up":
                attaqueDansLaBonneDirection = dy < -20 && Math.abs(dx) < 40;
                break;
            case "down":
                attaqueDansLaBonneDirection = dy > 20 && Math.abs(dx) < 40;
                break;
            case "left":
                attaqueDansLaBonneDirection = dx < -20 && Math.abs(dy) < 40;
                break;
            case "right":
                attaqueDansLaBonneDirection = dx > 20 && Math.abs(dy) < 40;
                break;
            case "up-right":
                attaqueDansLaBonneDirection = dx > 10 && dy < -10;
                break;
            case "up-left":
                attaqueDansLaBonneDirection = dx < -10 && dy < -10;
                break;
            case "down-right":
                attaqueDansLaBonneDirection = dx > 10 && dy > 10;
                break;
            case "down-left":
                attaqueDansLaBonneDirection = dx < -10 && dy > 10;
                break;
        }

        if (distance < seuilProximite && attaqueDansLaBonneDirection) {
            const degatsInfliges = Math.max(1, strong); // ou ajoute un bonus d’arme si tu veux
            skeleton.subirDegats(degatsInfliges);
            console.log("Le squelette subit des dégâts ! PV restants :", skeleton.pv);
        }

        attackTimeout = setTimeout(() => {
            player.src = lastIdleImage;
        }, 1000);
    }
}

document.addEventListener("mousedown", taper);

// Fermer l'inventaire avec Echap
document.addEventListener("keydown", (e) => {
    if (e.key === "i" || e.key === "I") {
        inventary();
    }
    if (e.key === "Escape") {
        document.getElementById("inventary-overlay").classList.remove("open");
    }
    if (e.key === "e" || e.key === "E") {
        coffre1.tryOpen();
        coffre2.tryOpen();
        // Ramassage d'une arme de coffre si proche
        [coffre1, coffre2].forEach(coffre => {
            if (coffre.rewardWeapon && !coffre.rewardTaken && coffre.rewardImg) {
                if (Date.now() < (coffre.rewardAvailableAt || 0)) return;
                const img = coffre.rewardImg;
                const rect = img.getBoundingClientRect();
                const playerRect = player.getBoundingClientRect();
                const dx = (rect.left + rect.width/2) - (playerRect.left + playerRect.width/2);
                const dy = (rect.top + rect.height/2) - (playerRect.top + playerRect.height/2);
                const dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 80) {
                    const slot = Array.from(document.querySelectorAll('.slot')).find(s => s.children.length === 0);
                    if (slot) {
                        const newEquip = new Equipement({
                            nom: coffre.rewardWeapon.nom,
                            type: coffre.rewardWeapon.type,
                            imgSrc: coffre.rewardWeapon.imgSrc,
                            strong: coffre.rewardWeapon.strong,
                            speed: coffre.rewardWeapon.speed,
                            defense: coffre.rewardWeapon.defense,
                            luck: coffre.rewardWeapon.luck,
                            rarity: coffre.rewardWeapon.rarity
                        });
                        slot.appendChild(newEquip.img);
                        makeEquipementDraggable(newEquip.img);
                        coffre.rewardTaken = true;
                        // --- SUPPRESSION DE L'IMAGE DE LA MAP ---
                        img.style.transition = "opacity 0.5s";
                        img.style.opacity = "0";
                        setTimeout(() => { if (img.parentNode) img.parentNode.removeChild(img); }, 500);
                    }
                }
            }
            
            // --- Ramassage des armes lâchées par le squelette ---
            if (skeleton.lootImgs) {
                skeleton.lootImgs.forEach(img => {
                    // Vérifie que c'est une arme (et pas une pièce)
                    if (img.className && img.className.includes("equipement-img")) {
                        const rect = img.getBoundingClientRect();
                        const playerRect = player.getBoundingClientRect();
                        const dx = (rect.left + rect.width/2) - (playerRect.left + playerRect.width/2);
                        const dy = (rect.top + rect.height/2) - (playerRect.top + playerRect.height/2);
                        const dist = Math.sqrt(dx*dx + dy*dy);
                        if (dist < 80) {
                            // Cherche un slot vide
                            const slot = Array.from(document.querySelectorAll('.slot')).find(s => s.children.length === 0);
                            if (slot) {
                                // Récupère l'objet Equipement associé à l'image
                                let equip = null;
                                if (img.__equipRef) {
                                    equip = img.__equipRef;
                                } else {
                                    // Si pas de ref, crée un Equipement générique
                                    equip = new Equipement({
                                        nom: "Arme inconnue",
                                        type: "arme",
                                        imgSrc: img.src
                                    });
                                }
                                // Clone pour l'inventaire
                                const newEquip = new Equipement({
                                    nom: equip.nom,
                                    type: equip.type,
                                    imgSrc: equip.imgSrc,
                                    strong: equip.strong,
                                    speed: equip.speed,
                                    defense: equip.defense,
                                    luck: equip.luck,
                                    rarity: equip.rarity
                                });
                                slot.appendChild(newEquip.img);
                                makeEquipementDraggable(newEquip.img);
                                // Nettoie le loot du squelette
                                skeleton.lootImgs = skeleton.lootImgs.filter(i => i !== img);
                                img.style.transition = "opacity 0.5s";
                                img.style.opacity = "0";
                                setTimeout(() => { if (img.parentNode) img.parentNode.removeChild(img); }, 500);
                            }
                        }
                    }
                });
            }

            // Ramassage des pièces (déjà présent)
            if (window.pieces) {
                window.pieces.forEach(piece => {
                    if (!piece.collected && piece.canCollect) {
                        piece.collect();
                    }
                });
            }
        });
    }
});

updatePlayer();


function updatePerspectiveZIndex() {
    // Récupère tous les objets dynamiques à afficher avec perspective
    const objets = [
        { el: player, y: positionY, h: PLAYER_HEIGHT },
        { el: skeleton.img, y: skeleton.y, h: skeleton.img.offsetHeight || PLAYER_HEIGHT }
        // Ajoute ici d'autres monstres ou PNJ si besoin
    ];
    if (skeleton.lootImgs) {
        skeleton.lootImgs.forEach(img => {
            if (img && img.parentNode) {
                const y = parseFloat(img.style.top) || skeleton.y;
                const h = img.offsetHeight || 32;
                objets.push({ el: img, y: y, h: h });
            }
        });
    }
    // Ajoute les coffres
    [coffre1, coffre2].forEach(coffre => {
        objets.push({ el: coffre.img, y: coffre.y, h: coffre.height });
        if (coffre.rewardImg && !coffre.rewardTaken) {
            // On suppose que l'image a un style.top en px
            const y = parseFloat(coffre.rewardImg.style.top) || coffre.y;
            const h = coffre.rewardImg.offsetHeight || 32;
            objets.push({ el: coffre.rewardImg, y: y, h: h });
        }
    });

    // --- Ajoute les pièces à la perspective ---
    if (window.pieces) {
        window.pieces.forEach(piece => {
            if (!piece.collected) {
                const y = parseFloat(piece.img.style.top) || piece.y;
                const h = piece.img.offsetHeight || piece.height || 16;
                objets.push({ el: piece.img, y: y, h: h });
            }
        });
    }

    // Trie par le bas du sprite (y + hauteur)
    objets.sort((a, b) => (a.y + a.h) - (b.y + b.h));

    // Attribue un z-index croissant (plus bas = devant)
    objets.forEach((obj, i) => {
        obj.el.style.zIndex = 10 + i; // 10 pour éviter d'être sous la map
    });
}

function updateInventoryStatsBars() {
    // Valeurs max
    const HP_MAX = 1000;
    const DEF_MAX = 100;
    const LUCK_MAX = 10;
    const STRONG_MAX = 100;
    const SPEEDATTAQUE_MIN = 0.5; // plus bas = plus rapide
    const SPEEDATTAQUE_MAX = 15;   // plus haut = plus lent

    // HP
    const hpPercent = Math.max(0, Math.min(1, playerPvMax / HP_MAX));
    document.getElementById("inv-hp-bar").style.width = (hpPercent * 160) + "px";

    // DEFENSE
    const defensePercent = Math.max(0, Math.min(1, defense / DEF_MAX));
    document.getElementById("inv-defense-bar").style.width = (defensePercent * 160) + "px";

    // LUCK
    const luckPercent = Math.max(0, Math.min(1, luck / LUCK_MAX));
    document.getElementById("inv-luck-bar").style.width = (luckPercent * 160) + "px";

    // STRONG
    const strongPercent = Math.max(0, Math.min(1, strong / STRONG_MAX));
    document.getElementById("inv-strong-bar").style.width = (strongPercent * 160) + "px";

    // SPEEDATTAQUE (inverse : plus petit = plus rempli)
    // SPEEDATTAQUE (plus haut = plus rempli)
    let speedPercent = (speedAttaque - SPEEDATTAQUE_MIN) / (SPEEDATTAQUE_MAX - SPEEDATTAQUE_MIN);
    speedPercent = Math.max(0, Math.min(1, speedPercent));
    document.getElementById("inv-speed-bar").style.width = (speedPercent * 160) + "px";
}

// Appelle cette fonction à la fin de updatePlayer()
updateInventoryStatsBars();

// --- MENU DE DÉMARRAGE ET COMMANDES ---
const startMenu = document.getElementById("start-menu");
const controlsMenu = document.getElementById("controls-menu");
const btnPlay = document.getElementById("btn-play");
const btnControls = document.getElementById("btn-controls");
const btnControlsOk = document.getElementById("btn-controls-ok");

// Par défaut, cache le jeu et affiche le menu
document.getElementById("game-container").style.display = "none";
document.getElementById("player-stats-ui").style.display = "none";
document.getElementById("inventary-overlay").style.display = "none";
document.getElementById("gameover-overlay").style.display = "none";

// Pour stocker les touches personnalisées
let customKeys = {
    up: "z",
    down: "s",
    left: "q",
    right: "d",
    attack: "clic droit",
    inventaire: "i",
    open: "e"
};

// Charge les touches depuis le localStorage si dispo
if (localStorage.getItem("customKeys")) {
    customKeys = JSON.parse(localStorage.getItem("customKeys"));
    document.getElementById("key-up").value = customKeys.up;
    document.getElementById("key-down").value = customKeys.down;
    document.getElementById("key-left").value = customKeys.left;
    document.getElementById("key-right").value = customKeys.right;
    document.getElementById("key-attack").value = customKeys.attack;
    document.getElementById("key-inventaire").value = customKeys.inventaire;
    document.getElementById("key-open").value = customKeys.open;
}

// Ouvre le menu de commandes
btnControls.onclick = () => {
    startMenu.style.display = "none";
    controlsMenu.style.display = "flex";
};
// Ferme le menu de commandes
btnControlsOk.onclick = () => {
    controlsMenu.style.display = "none";
    startMenu.style.display = "flex";
    // Sauvegarde les touches
    customKeys.up = document.getElementById("key-up").value || "z";
    customKeys.down = document.getElementById("key-down").value || "s";
    customKeys.left = document.getElementById("key-left").value || "q";
    customKeys.right = document.getElementById("key-right").value || "d";
    customKeys.attack = document.getElementById("key-attack").value || "clic droit";
    customKeys.inventaire = document.getElementById("key-inventaire").value || "i";
    customKeys.open = document.getElementById("key-open").value || "e";
    localStorage.setItem("customKeys", JSON.stringify(customKeys));
};

// Lance la partie
btnPlay.onclick = () => {
    startMenu.style.display = "none";
    document.getElementById("game-container").style.display = "";
    document.getElementById("player-stats-ui").style.display = "";
    document.getElementById("inventary-overlay").style.display = "";
    document.getElementById("gameover-overlay").style.display = "";
};

// --- ADAPTE LES TOUCHES DU JEU ---
function getKeyName(e) {
    if (e.key.length === 1) return e.key.toLowerCase();
    if (e.key === " ") return "espace";
    if (e.key === "Escape") return "echap";
    return e.key.toLowerCase();
}

// Remplace les vérifications de touches dans le jeu par customKeys
document.addEventListener("keydown", (e) => {
    const key = getKeyName(e);
    if (key === customKeys.inventaire) {
        inventary();
    }
    if (key === "echap") {
        document.getElementById("inventary-overlay").classList.remove("open");
    }
    if (key === customKeys.open) {
        coffre1.tryOpen();
        coffre2.tryOpen();
        // ... (le reste du ramassage déjà présent)
    }
    // Pour le déplacement, on modifie keys[] pour utiliser les touches personnalisées
    if (key === customKeys.up) keys["z"] = true;
    if (key === customKeys.down) keys["s"] = true;
    if (key === customKeys.left) keys["q"] = true;
    if (key === customKeys.right) keys["d"] = true;
});
document.addEventListener("keyup", (e) => {
    const key = getKeyName(e);
    if (key === customKeys.up) keys["z"] = false;
    if (key === customKeys.down) keys["s"] = false;
    if (key === customKeys.left) keys["q"] = false;
    if (key === customKeys.right) keys["d"] = false;
});