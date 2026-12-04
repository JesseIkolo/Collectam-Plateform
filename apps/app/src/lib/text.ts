/** Première lettre en minuscule, le reste intact : « Gravats et BTP » devient « gravats et BTP ». */
export const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase() + text.slice(1);
