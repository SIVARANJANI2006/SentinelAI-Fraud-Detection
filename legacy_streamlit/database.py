import sqlite3

DB_NAME = "fraud_detection.db"

def get_connection():
    return sqlite3.connect(DB_NAME)

def create_table():
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            amount REAL,
            transaction_type TEXT,
            risk_score REAL,
            prediction TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.commit()
    conn.close()

def save_transaction(amount, transaction_type, risk_score, prediction):
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        INSERT INTO transactions
        (amount, transaction_type, risk_score, prediction)
        VALUES (?, ?, ?, ?)
    """, (amount, transaction_type, risk_score, prediction))

    conn.commit()
    conn.close()