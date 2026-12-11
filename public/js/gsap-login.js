document.addEventListener("DOMContentLoaded", () => {
  if (typeof gsap === "undefined") {
    console.error("GSAP belum dimuat!");
    return;
  }

  const login = document.querySelector(".login-container");

  if (!login) return;

  // =================================
  // LOGIN TIMELINE
  // =================================

  const tl = gsap.timeline({
    defaults: {
      ease: "power3.out",
    },
  });

  // Container login
  tl.from(login, {
    y: 60,
    opacity: 0,
    scale: 0.95,
    duration: 0.8,
  });

  // Judul login
  tl.from(
    ".login-title",
    {
      y: -25,
      opacity: 0,
      scale: 0.8,
      duration: 0.6,
      ease: "back.out(1.7)",
    },
    "-=0.4",
  );

  // Input email dan password
  tl.from(
    ".login-container .inputbox",
    {
      y: 30,
      opacity: 0,
      stagger: 0.15,
      duration: 0.6,
    },
    "-=0.2",
  );

  // Link register dan lupa password
  tl.from(
    ".login-links a",
    {
      y: 15,
      opacity: 0,
      stagger: 0.15,
      duration: 0.5,
    },
    "-=0.2",
  );

  // =================================
  // BUTTON HOVER
  // =================================

  const button = document.querySelector(".btn-login");

  if (button) {
    button.addEventListener("mouseenter", () => {
      gsap.to(button, {
        scale: 1.06,
        duration: 0.25,
        ease: "power2.out",
      });
    });

    button.addEventListener("mouseleave", () => {
      gsap.to(button, {
        scale: 1,
        duration: 0.25,
        ease: "power2.out",
      });
    });
  }

  // =================================
  // INPUT FOCUS ANIMATION
  // =================================

  document.querySelectorAll(".login-container input").forEach((input) => {
    input.addEventListener("focus", () => {
      gsap.to(input, {
        scale: 1.02,
        duration: 0.2,
      });
    });

    input.addEventListener("blur", () => {
      gsap.to(input, {
        scale: 1,
        duration: 0.2,
      });
    });
  });
});
