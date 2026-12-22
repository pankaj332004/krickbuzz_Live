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
            required: true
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
        refreshTokenHash: {
            type: String,
            default: null
        }
    }
)

module.exports = mongoose.model("User", userSchema);