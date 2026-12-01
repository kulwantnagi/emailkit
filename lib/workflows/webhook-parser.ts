/**
 * Helper to parse and extract structured contact data (name, email, phone, custom fields)
 * from arbitrary incoming webhook payloads (JSON, URL-encoded, nested, Stripe, Zapier, Webflow, etc.)
 */

export interface ExtractedWebhookData {
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  customFields: Record<string, any>;
  allData: Record<string, any>;
}

export function parseWebhookPayload(
  rawBody: any,
  queryParams: Record<string, string> = {}
): ExtractedWebhookData {
  let bodyObj: Record<string, any> = {};

  if (typeof rawBody === 'string') {
    try {
      bodyObj = JSON.parse(rawBody);
    } catch {
      // Try url-encoded query string parse
      try {
        const params = new URLSearchParams(rawBody);
        const parsed: Record<string, any> = {};
        params.forEach((val, key) => {
          parsed[key] = val;
        });
        bodyObj = parsed;
      } catch {
        bodyObj = { raw: rawBody };
      }
    }
  } else if (rawBody && typeof rawBody === 'object') {
    bodyObj = rawBody;
  }

  // Combine query parameters and body (body takes precedence)
  const combined: Record<string, any> = { ...queryParams, ...bodyObj };

  // Flatten nested objects that commonly wrap webhook data (e.g. data, contact, customer, lead, user)
  const candidateObjects: Record<string, any>[] = [combined];

  ['data', 'contact', 'customer', 'customer_details', 'lead', 'user', 'body', 'payload', 'subscriber'].forEach(
    (key) => {
      if (combined[key] && typeof combined[key] === 'object' && !Array.isArray(combined[key])) {
        candidateObjects.unshift(combined[key]);
      }
    }
  );

  // Helper to find first matching key across candidates case-insensitively
  const findValue = (...targetKeys: string[]): any => {
    for (const obj of candidateObjects) {
      for (const target of targetKeys) {
        // Direct match
        if (obj[target] !== undefined && obj[target] !== null && String(obj[target]).trim() !== '') {
          return obj[target];
        }
        // Case-insensitive match
        const lowerTarget = target.toLowerCase();
        for (const [k, v] of Object.entries(obj)) {
          if (k.toLowerCase() === lowerTarget && v !== undefined && v !== null && String(v).trim() !== '') {
            return v;
          }
        }
      }
    }
    return null;
  };

  // 1. EXTRACT EMAIL
  let emailRaw = findValue(
    'email',
    'email_address',
    'emailAddress',
    'user_email',
    'customer_email',
    'contact_email',
    'mail',
    'e-mail'
  );

  let email: string | null = null;
  if (emailRaw && typeof emailRaw === 'string') {
    const trimmed = emailRaw.trim().toLowerCase();
    if (trimmed.includes('@')) {
      email = trimmed;
    }
  }

  // 2. EXTRACT PHONE
  let phoneRaw = findValue(
    'phone',
    'phone_number',
    'phoneNumber',
    'mobile',
    'mobile_number',
    'mobileNumber',
    'telephone',
    'tel',
    'contact_number',
    'whatsapp'
  );

  let phone: string | null = null;
  if (phoneRaw !== null && phoneRaw !== undefined) {
    phone = String(phoneRaw).trim();
  }

  // 3. EXTRACT FIRST & LAST NAME
  let firstName: string | null = null;
  let lastName: string | null = null;

  const fNameRaw = findValue('first_name', 'firstName', 'fname', 'given_name', 'givenName');
  const lNameRaw = findValue('last_name', 'lastName', 'lname', 'family_name', 'familyName');

  if (fNameRaw) firstName = String(fNameRaw).trim();
  if (lNameRaw) lastName = String(lNameRaw).trim();

  // If first name not explicitly provided, try full name field
  if (!firstName) {
    const fullNameRaw = findValue('name', 'full_name', 'fullName', 'contact_name', 'customer_name');
    if (fullNameRaw && typeof fullNameRaw === 'string') {
      const parts = fullNameRaw.trim().split(/\s+/);
      firstName = parts[0] || null;
      if (parts.length > 1 && !lastName) {
        lastName = parts.slice(1).join(' ');
      }
    }
  }

  // 4. EXTRACT CUSTOM FIELDS (Any field other than standard extracted ones)
  const reservedKeys = new Set([
    'email',
    'email_address',
    'emailaddress',
    'user_email',
    'customer_email',
    'contact_email',
    'mail',
    'e-mail',
    'phone',
    'phone_number',
    'phonenumber',
    'mobile',
    'mobilenumber',
    'mobile_number',
    'telephone',
    'tel',
    'contact_number',
    'whatsapp',
    'name',
    'full_name',
    'fullname',
    'first_name',
    'firstname',
    'fname',
    'last_name',
    'lastname',
    'lname',
    'given_name',
    'family_name',
  ]);

  const customFields: Record<string, any> = {};
  const allData: Record<string, any> = {};

  // Flatten and copy all data
  for (const [key, value] of Object.entries(combined)) {
    allData[key] = value;
    if (!reservedKeys.has(key.toLowerCase()) && typeof value !== 'function') {
      customFields[key] = value;
    }
  }

  // Also include custom fields found in candidate sub-objects
  for (const candidate of candidateObjects) {
    if (candidate === combined) continue;
    for (const [key, value] of Object.entries(candidate)) {
      if (!reservedKeys.has(key.toLowerCase()) && customFields[key] === undefined) {
        customFields[key] = value;
        allData[key] = value;
      }
    }
  }

  // Inject normalized standard fields into allData for easy access
  if (email) allData.email = email;
  if (firstName) allData.firstName = firstName;
  if (lastName) allData.lastName = lastName;
  if (phone) allData.phone = phone;

  return {
    email,
    firstName,
    lastName,
    phone,
    customFields,
    allData,
  };
}
