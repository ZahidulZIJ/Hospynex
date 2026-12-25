const form = document.getElementById("loginForm");
const message = document.getElementById("message");
const button = document.getElementById("submitButton");
const passwordInput = document.getElementById("password");

document.getElementById("togglePassword").addEventListener("click", () => {
  const isPassword = passwordInput.type === "password";
  passwordInput.type = isPassword ? "text" : "password";
  document.getElementById("togglePassword").setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
});

document.getElementById("forgotLink").addEventListener("click", (event) => {
  event.preventDefault();
  message.className = "message";
  message.textContent = "Please contact your system administrator to reset your password.";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.className = "message";
  message.textContent = "";
  button.disabled = true;
  button.querySelector("span").textContent = "Signing in...";

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: document.getElementById("email").value,
        password: passwordInput.value
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Unable to sign in.");

    message.className = "message success";
    message.textContent = "Login successful. Opening your workspace...";
    window.location.href = result.redirect;
  } catch (error) {
    message.textContent = error.message;
    button.disabled = false;
    button.querySelector("span").textContent = "Sign in to dashboard";
  }
});
