import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyC-n-Al56yX5L9JLlXcFDtePB5HpJ8NPjc",
  authDomain: "diky-phone-store.firebaseapp.com",
  projectId: "diky-phone-store",
  storageBucket: "diky-phone-store.firebasestorage.app",
  messagingSenderId: "811834629049",
  appId: "1:811834629049:web:d2a430bae9bf57bb0db468",
  measurementId: "G-TBFSKH1MPL"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);