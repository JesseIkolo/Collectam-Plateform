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
    // Décision de l'équipe sur un dossier collecteur. Le détail (pièces à refaire, motif) se lit dans l'application.
    dossierApproved: {
        fr: () => 'Collectam : votre dossier collecteur est validé. Vous pouvez accepter des missions dans l’application.',
        en: () => 'Collectam: your collector file is approved. You can now accept missions in the app.',
        es: () => 'Collectam: su expediente de recolector está aprobado. Ya puede aceptar misiones en la aplicación.',
    },
    dossierToComplete: {
        fr: () => 'Collectam : votre dossier collecteur est à compléter. Ouvrez l’application pour voir ce qu’il faut corriger.',
        en: () => 'Collectam: your collector file needs a correction. Open the app to see what to fix.',
        es: () => 'Collectam: su expediente de recolector necesita una corrección. Abra la aplicación para ver qué corregir.',
    },
    dossierRejected: {
        fr: () => 'Collectam : votre dossier collecteur n’a pas été retenu. Le motif est indiqué dans l’application.',
        en: () => 'Collectam: your collector file was not accepted. The reason is shown in the app.',
        es: () => 'Collectam: su expediente de recolector no ha sido aceptado. El motivo figura en la aplicación.',
    },
};

exports.render = (template, lang, params) => {
    const byLang = templates[template];
    if (!byLang) throw new Error(`Modèle de message inconnu : ${template}`);
    return (byLang[lang] || byLang.fr)(params);
};
