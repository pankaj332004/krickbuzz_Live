// User schema: email (unique), passwordHash, name, role (fan | admin)
const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const userSchema = new Schema(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },
        passwordHash: {
            type: String,
            default: null
        },
        authProvider: {
            type: String,
            enum: ["local", "google"],
            default: "local"
        },
        googleId: {
            type: String,
            default: null,
            index: true
        },
        name: {
            type: String,
            required: true,
            trim: true
        },
        role: {
            type: String,
            enum: ["fan", "admin"],
            default: "fan"
        },
        avatarUrl: {
            type: String,
            default: null
        },
        refreshTokenHash: {
            type: String,
            default: null
        },
        resetPasswordTokenHash: {
            type: String,
            default: null
        },
        resetPasswordExpiresAt: {
            type: Date,
            default: null
        }
    }
)

module.exports = mongoose.model("User", userSchema);