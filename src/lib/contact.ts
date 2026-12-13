export const CONTACT_LIMITS = { name: 100, email: 254, message: 5000 } as const;
export type ContactData = { name: string; email: string; message: string };
export type ContactErrors = Record<keyof ContactData, string>;
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function validateContact(data: ContactData): ContactErrors {
  const name = data.name.trim();
  const email = data.email.trim();
  const message = data.message.trim();
  return {
    name: !name ? 'nameEmpty' : name.length > CONTACT_LIMITS.name ? 'nameLong' : '',
    email: !email ? 'emailEmpty' : email.length > CONTACT_LIMITS.email || !EMAIL_REGEX.test(email) ? 'emailInvalid' : '',
    message: !message ? 'messageEmpty' : message.length < 10 ? 'messageShort' : message.length > CONTACT_LIMITS.message ? 'messageLong' : '',
  };
}
