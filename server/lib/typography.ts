/** Espace insécable avant ? ! : et dans les guillemets : un signe ne se retrouve jamais seul au début d'une ligne. */
export const french = (text: string) => text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
