import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { APP_URL } from '@/lib/config/app';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: formId } = await params;

    const form = await db.form.findUnique({
      where: { id: formId },
    });

    if (!form || form.status !== 'ACTIVE') {
      return new NextResponse('/* Form is inactive or not found */', {
        status: 404,
        headers: { 'Content-Type': 'application/javascript' },
      });
    }

    // Increment views count asynchronously
    db.form.update({
      where: { id: formId },
      data: { viewsCount: { increment: 1 } },
    }).catch(console.error);

    const keys = await db.emailSetting.findUnique({
      where: { id: 'default' },
      select: { turnstileSiteKey: true, turnstileSecret: true },
    });
    // Both keys, matching the submit route: a widget without a check (or the reverse) helps nobody.
    const siteKey = keys?.turnstileSecret ? keys.turnstileSiteKey || '' : '';

    const baseUrl = APP_URL;
    const formType = form.type || 'INLINE';
    const title = form.title.replace(/"/g, '\\"');
    const description = (form.description || '').replace(/"/g, '\\"');
    const buttonText = (form.buttonText || 'Subscribe').replace(/"/g, '\\"');
    const successMessage = (form.successMessage || 'Thank you for subscribing!').replace(/"/g, '\\"');
    const redirectUrl = form.redirectUrl || '';

    // Generate responsive, self-contained JavaScript embed code
    const jsCode = `(function() {
  var formId = "${form.id}";
  var submitUrl = "${baseUrl}/api/forms/${form.id}/submit";
  var type = "${formType}";
  var redirectUrl = "${redirectUrl}";
  var siteKey = ${JSON.stringify(siteKey).replace(/</g, '\\u003c')};

  var containerId = "lw-form-" + formId;
  if (document.getElementById(containerId)) return; // already rendered

  var wrapper = document.createElement("div");
  wrapper.id = containerId;

  var style = document.createElement("style");
  style.textContent = \`
    #\${containerId} {
      font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-sizing: border-box;
    }
    #\${containerId} * {
      box-sizing: border-box;
    }
    .lw-card {
      background: #FFFFFF;
      border: 1px solid #E5E5DF;
      border-radius: 20px;
      padding: 28px;
      max-width: 460px;
      width: 100%;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.06);
      color: #111111;
      text-align: left;
    }
    .lw-modal-overlay {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(0,0,0,0.6);
      backdrop-filter: blur(4px);
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .lw-slide-wrapper {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 999999;
      max-width: 380px;
      animation: lwSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes lwSlideUp {
      from { transform: translateY(40px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    .lw-close-btn {
      float: right;
      background: none;
      border: none;
      font-size: 20px;
      cursor: pointer;
      color: #888;
      line-height: 1;
      padding: 2px 6px;
    }
    .lw-close-btn:hover { color: #111; }
    .lw-title {
      font-size: 20px;
      font-weight: 800;
      color: #111111;
      margin: 0 0 8px 0;
      line-height: 1.25;
      letter-spacing: -0.02em;
    }
    .lw-desc {
      font-size: 13px;
      color: #666660;
      margin: 0 0 20px 0;
      line-height: 1.5;
    }
    .lw-input-group {
      margin-bottom: 12px;
    }
    .lw-input {
      width: 100%;
      padding: 12px 16px;
      font-size: 14px;
      border: 1px solid #D6D6CF;
      border-radius: 12px;
      background: #FAFAF7;
      color: #111111;
      outline: none;
      transition: border 0.15s ease, background 0.15s ease;
    }
    .lw-input:focus {
      border-color: #8BE600;
      background: #FFFFFF;
      box-shadow: 0 0 0 3px rgba(139, 230, 0, 0.2);
    }
    .lw-submit-btn {
      width: 100%;
      background: #8BE600;
      color: #0B0B0B;
      font-weight: 800;
      font-size: 14px;
      padding: 13px 20px;
      border: none;
      border-radius: 12px;
      cursor: pointer;
      margin-top: 6px;
      transition: background 0.15s ease, transform 0.1s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      letter-spacing: -0.01em;
    }
    .lw-submit-btn:hover {
      background: #7cd300;
      transform: translateY(-1px);
    }
    .lw-submit-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
      transform: none;
    }
    .lw-feedback {
      margin-top: 12px;
      font-size: 13px;
      padding: 10px 14px;
      border-radius: 10px;
      display: none;
    }
    .lw-feedback.lw-success {
      display: block;
      background: #F0FDF4;
      color: #166534;
      border: 1px solid #BBF7D0;
      font-weight: 600;
    }
    .lw-suggestion {
      background: none;
      border: none;
      padding: 0;
      font: inherit;
      font-weight: 700;
      color: inherit;
      text-decoration: underline;
      cursor: pointer;
    }
    .lw-feedback.lw-error {
      display: block;
      background: #FEF2F2;
      color: #991B1B;
      border: 1px solid #FECACA;
    }
  \`;
  document.head.appendChild(style);

  var cardHtml = \`
    <div class="lw-card">
      \${type !== 'INLINE' ? '<button type="button" class="lw-close-btn" aria-label="Close">&times;</button>' : ''}
      <h3 class="lw-title">${title}</h3>
      \${"${description}" ? '<p class="lw-desc">${description}</p>' : ''}
      <form class="lw-form-element">
        <div class="lw-input-group">
          <input type="text" name="firstName" placeholder="First Name (optional)" class="lw-input" />
        </div>
        <div class="lw-input-group">
          <input type="email" name="email" required placeholder="Enter your email" class="lw-input" />
        </div>
        <div style="position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden;" aria-hidden="true">
          <label>Leave this field empty <input type="text" name="website" tabindex="-1" autocomplete="off" /></label>
        </div>
        <div class="lw-turnstile"></div>
        <button type="submit" class="lw-submit-btn">
          <span>${buttonText}</span>
        </button>
        <div class="lw-feedback"></div>
      </form>
    </div>
  \`;

  if (type === "MODAL") {
    wrapper.className = "lw-modal-overlay";
    wrapper.innerHTML = cardHtml;
    document.body.appendChild(wrapper);
  } else if (type === "SLIDE_IN") {
    wrapper.className = "lw-slide-wrapper";
    wrapper.innerHTML = cardHtml;
    document.body.appendChild(wrapper);
  } else {
    // INLINE: insert next to the script tag
    wrapper.innerHTML = cardHtml;
    var currentScript = document.currentScript;
    if (currentScript && currentScript.parentNode) {
      currentScript.parentNode.insertBefore(wrapper, currentScript);
    } else {
      document.body.appendChild(wrapper);
    }
  }

  // Handle Close button for modal / slide
  var closeBtn = wrapper.querySelector(".lw-close-btn");
  if (closeBtn) {
    closeBtn.addEventListener("click", function() {
      wrapper.remove();
    });
  }

  // Handle Form Submission
  var formElem = wrapper.querySelector(".lw-form-element");
  var submitBtn = wrapper.querySelector(".lw-submit-btn");
  var feedback = wrapper.querySelector(".lw-feedback");

  // Cloudflare's script is loaded only when a site key is set, once per page.
  var widgetId = null;
  var checkBroken = false;
  // A blocked or failed script leaves no widget, so say what to do.
  var checkFailed = function() {
    checkBroken = true;
    var note = wrapper.querySelector(".lw-feedback");
    note.className = "lw-feedback lw-error";
    note.textContent = "The security check could not load. Turn off any blocker for this page, then reload and try again.";
    note.style.display = "block";
  };
  if (siteKey) {
    var renderCheck = function() {
      if (!window.turnstile) {
        checkFailed();
      } else if (widgetId === null) {
        widgetId = window.turnstile.render(wrapper.querySelector(".lw-turnstile"), { sitekey: siteKey });
      }
    };
    if (window.turnstile) {
      renderCheck();
    } else {
      var api = document.getElementById("lw-turnstile-api");
      if (!api) {
        api = document.createElement("script");
        api.id = "lw-turnstile-api";
        api.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        api.async = true;
        document.head.appendChild(api);
      }
      // An earlier form on this page may already have seen the script fail.
      if (api.lwFailed) checkFailed();
      api.addEventListener("load", renderCheck);
      api.addEventListener("error", function() { api.lwFailed = true; });
      api.addEventListener("error", checkFailed);
    }
  }
  // A token works once, so the check starts again after every answer.
  function resetCheck() {
    if (widgetId !== null) window.turnstile.reset(widgetId);
  }

  formElem.addEventListener("submit", function(e) {
    e.preventDefault();
    if (checkBroken) {
      checkFailed();
      return;
    }
    submitBtn.disabled = true;
    feedback.className = "lw-feedback";
    feedback.style.display = "none";

    var firstName = formElem.querySelector('input[name="firstName"]').value;
    var email = formElem.querySelector('input[name="email"]').value;

    fetch(submitUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName: firstName, email: email, website: formElem.querySelector('input[name="website"]').value, turnstileToken: widgetId !== null ? window.turnstile.getResponse(widgetId) : undefined })
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      resetCheck();
      if (data.success) {
        if (data.redirectUrl) {
          window.location.href = data.redirectUrl;
          return;
        }
        formElem.reset();
        feedback.className = "lw-feedback lw-success";
        feedback.textContent = data.message || "${successMessage}";
        feedback.style.display = "block";
      } else {
        submitBtn.disabled = false;
        feedback.className = "lw-feedback lw-error";
        feedback.textContent = data.error || "Submission failed. Please check your email.";
        if (data.suggestion) {
          feedback.textContent = "Did you mean ";
          var fix = document.createElement("button");
          fix.type = "button";
          fix.className = "lw-suggestion";
          fix.textContent = data.suggestion;
          fix.addEventListener("click", function() {
            formElem.querySelector('input[name="email"]').value = data.suggestion;
            feedback.className = "lw-feedback";
            feedback.style.display = "none";
          });
          feedback.appendChild(fix);
          feedback.appendChild(document.createTextNode("?"));
        }
        feedback.style.display = "block";
      }
    })
    .catch(function(err) {
      resetCheck();
      submitBtn.disabled = false;
      feedback.className = "lw-feedback lw-error";
      feedback.textContent = "Network error. Please try again later.";
      feedback.style.display = "block";
    });
  });
})();
`;

    return new NextResponse(jsCode, {
      status: 200,
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=60',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error: any) {
    console.error('Embed script generation error:', error);
    return new NextResponse('/* Error generating embed script */', {
      status: 500,
      headers: { 'Content-Type': 'application/javascript' },
    });
  }
}
