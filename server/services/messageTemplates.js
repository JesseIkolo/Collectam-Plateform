// Textes des messages envoyés par WhatsApp, par langue. Courts : un message, une information.
const templates = {
    otp: {
        fr: ({ code }) => `Collectam : votre code est ${code}. Il expire dans 10 minutes. Ne le partagez avec personne.`,
        en: ({ code }) => `Collectam: your code is ${code}. It expires in 10 minutes. Do not share it with anyone.`,
        es: ({ code }) => `Collectam: su código es ${code}. Caduca en 10 minutos. No lo comparta con nadie.`,
    },
    waitlistConfirmation: {
        fr: ({ firstName, position, quartier, url }) =>
            `Collectam : c’est noté, ${firstName} ! Vous êtes n° ${position} sur la liste de ${quartier}. Nous vous écrirons ici dès l’ouverture du quartier. Invitez vos voisins pour passer devant : ${url}`,
        en: ({ firstName, position, quartier, url }) =>
            `Collectam: you’re in, ${firstName}! You are no. ${position} on the ${quartier} list. We will write to you here as soon as your neighbourhood opens. Invite your neighbours to move up: ${url}`,
        es: ({ firstName, position, quartier, url }) =>
            `Collectam: ¡anotado, ${firstName}! Es el n.º ${position} de la lista de ${quartier}. Le escribiremos aquí en cuanto abra su barrio. Invite a sus vecinos para avanzar: ${url}`,
    },
};

exports.render = (template, lang, params) => {
    const byLang = templates[template];
    if (!byLang) throw new Error(`Modèle de message inconnu : ${template}`);
    return (byLang[lang] || byLang.fr)(params);
};
