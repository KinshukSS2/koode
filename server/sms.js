// Swap the body of sendOtp for your SMS provider (MSG91, Twilio, etc.) before
// going live. In India, most providers need DLT registration first.
export const smsReady = false; // set to true once sendOtp really sends an SMS

export async function sendOtp(phone, code) {
  console.log(`\n  Login code for ${phone}:  ${code}\n`);
}
