# Roque

Jouer aux échecs contre l'ordinateur, du débutant (250 Elo) au niveau maximum de Stockfish.
Tout tourne dans le navigateur : pas de serveur, pas de compte.

**Jouer en ligne : [roque-seven.vercel.app](https://roque-seven.vercel.app)**

## Lancer en local

Il faut Node.js 24 (22.12 au minimum).

```bash
npm install
npm run dev
```

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` | Vérifie les types et produit `dist/`, à déposer sur n'importe quel hébergement statique |
| `npm run preview` | Sert `dist/` en local |
| `npm test` | Tests des règles, du déroulement de partie et du moteur |
| `npm run calibrate` | Mesure la force des niveaux en les faisant jouer entre eux (plusieurs minutes) |

## Jouer

- Glisser-déposer, clic sur la pièce puis sur la case, ou clavier (Tab jusqu'à l'échiquier, flèches, Entrée).
- Pendant la réflexion du bot, jouer un coup le met en attente (premove). Un clic l'annule.
- Clic droit : marquer une case ou tracer une flèche.
- `←` `→` parcourent la partie, `↑` `↓` vont au début et à la fin, `F` retourne l'échiquier.
- La partie en cours est conservée si l'onglet est fermé.

## Bilan de partie

À la fin d'une partie, **Bilan de la partie** fait analyser chaque coup par Stockfish (plusieurs moteurs en parallèle,
dans le navigateur) :

- une note par coup : brillant, super, meilleur, excellent, bon, théorique, imprécision, erreur, occasion manquée, gaffe ;
- la précision de chaque camp et la courbe de l'avantage ;
- une explication en français, construite à partir de faits vérifiés (matériel gagné ou perdu au bout de la variante,
  mat permis ou manqué, évolution de la position) ;
- les trois meilleurs choix de chaque position : **Meilleur coup** et **La punition** jouent un seul coup sur l'échiquier,
  seuls les mats sont rejoués en entier, jusqu'au mat ;
- **Ta variante** : pendant la relecture, joue n'importe quel coup sur l'échiquier, pour toi comme pour l'adversaire.
  Chaque coup est analysé en direct (environ 2 secondes) et noté avec exactement la même méthode que la partie.

Les mats sont vérifiés jusqu'au bout. Une variante de mat se termine toujours par un mat réel sur l'échiquier, et un
chercheur exact (toutes les défenses essayées) complète le moteur sur les mats par échecs successifs, jusqu'à 5 coups.

Les parties terminées sont gardées dans **Tes parties** (bouton horloge en haut), avec leur bilan.

Les seuils des notes sont ceux publiés par chess.com (chances de gain perdues), la précision suit la méthode de Lichess,
et les coups théoriques viennent des ouvertures de Lichess (domaine public). Pour régénérer cette base :
`node scripts/build-theory.mjs`.

## Mat en 1

L'onglet **Mat en 1** propose 400 problèmes, en quatre paliers de 100 (facile, moyen, difficile, expert), avec autant
de positions où les blancs jouent que de positions où les noirs jouent.

- Chaque position vient d'une partie jouée par les bots de l'application depuis la position initiale : elle est donc
  atteignable, et le problème garde tous les coups qui y mènent. Le dernier coup adverse est rejoué au lancement.
- Dans chaque position, **un seul** coup donne mat. Les tests vérifient les 400 problèmes un par un.
- Un coup faux est expliqué : pas d'échec, pat, pièce qui peut être prise, roi qui s'échappe, échec paré.
- La difficulté tient compte des fausses pistes (échecs qui ne matent pas), du nombre de coups possibles, de la pièce
  qui mate, des coups discrets (sans prise), des échecs à la découverte, des promotions, du roque et de la prise en
  passant. Les paliers sont des quarts de cette échelle.
- Série en cours, record et progression par palier sont gardés dans le navigateur.

Pour régénérer les problèmes (une quarantaine de minutes) : `node scripts/build-puzzles.mjs`.

## Organisation

```
src/
  chess/       règles et position : fin de partie, premoves, notation, ouvertures,
               suivi des pièces d'une position à l'autre (pour les animations)
  engine/      client UCI, niveaux, choix du coup du bot, analyse
  game/        déroulement d'une partie (store), pendule, sauvegarde, historique, sons, PGN
  review/      bilan : analyse, notes, précision, explications, mats, théorie
  puzzles/     mini-jeu « Mat en 1 » : problèmes, vérification des coups, progression
  components/  interface React
public/engine/ Stockfish 19 « lite », version mono-thread
```

Les règles viennent de [chess.js](https://github.com/jhlywa/chess.js). `GameStore` ne dépend pas de React :
il reçoit un bot et un analyste en paramètres, ce qui permet de le tester avec de faux moteurs.

### Niveaux

- **Dès 1320 Elo**, Stockfish se bride lui-même (`UCI_Elo`). À 3200, il joue sans limite.
- **En dessous**, il évalue tous les coups à faible profondeur, puis le bot ajoute à chaque évaluation une
  erreur aléatoire. Plus le niveau est bas, plus l'erreur est grande. L'échelle est mesurée par
  `npm run calibrate`, avec les niveaux bridés de Stockfish comme référence.

Les Elo sont ceux de l'échelle de Stockfish. Ils ne correspondent pas exactement à un classement chess.com ou FIDE.

## Mise en ligne

Le projet est relié à Vercel : chaque push sur `main` redéploie le site. Les réglages sont dans `vercel.json`.

## Licences

- Stockfish et [Stockfish.js](https://github.com/nmrugg/stockfish.js) sont sous GPL v3 (`public/engine/COPYING.txt`).
  Publier l'application implique de respecter cette licence, d'où la GPL pour l'ensemble du projet.
- Dessins des pièces : Colin M.L. Burnett (Cburnett), licence BSD, recolorés.
- Polices Bricolage Grotesque et Onest : SIL Open Font License.
