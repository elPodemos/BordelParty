// Les animations de l'écran font partie du jeu : elles sont actives même si Windows coupe ses « effets d'animation ».
// On peut les couper dans le menu Volume. (Les téléphones, eux, suivent leur propre réglage.)
const KEY = 'bp-calm';

export const motion = {
  calm: localStorage.getItem(KEY) === '1',
  set(calm: boolean): void {
    this.calm = calm;
    localStorage.setItem(KEY, calm ? '1' : '0');
    this.apply();
  },
  apply(): void { document.documentElement.classList.toggle('calm', this.calm); },
};
motion.apply();
