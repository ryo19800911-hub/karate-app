import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyDBeR6ZDWJDw1QF_L7bju8xFBnvSz3MVnQ",
  authDomain: "karate-training-83501.web.app",
  projectId: "karate-training-83501",
  storageBucket: "karate-training-83501.firebasestorage.app",
  messagingSenderId: "677084965627",
  appId: "1:677084965627:web:2d0c51dbc3c032216b1e5e"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();