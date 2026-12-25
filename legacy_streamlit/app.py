import streamlit as st
import pandas as pd

from database import create_table, save_transaction
from fraud_model import train_model, predict_fraud

st.set_page_config(
    page_title="AI Fraud Detection",
    page_icon="🛡️",
    layout="wide"
)

create_table()

model = train_model()

st.title("🛡️ AI Fraud Detection System")
st.write("Machine Learning Based Transaction Monitoring")

st.divider()

st.subheader("Transaction Analysis")

amount = st.number_input(
    "Transaction Amount",
    min_value=1.0,
    value=1000.0
)

transaction_type = st.selectbox(
    "Transaction Type",
    ["UPI", "Card", "Bank Transfer", "Online Payment"]
)

if st.button("Analyze Transaction"):

    prediction, risk_score = predict_fraud(model, amount)

    save_transaction(
        amount,
        transaction_type,
        risk_score,
        prediction
    )

    st.metric("Risk Score", f"{risk_score}%")

    if prediction == "Suspicious":
        st.error("⚠️ Suspicious Transaction Detected")
    else:
        st.success("✅ Normal Transaction")

st.divider()

st.subheader("Project Information")

st.info(
    "This is an educational ML demo. "
    "It does not determine real financial fraud."
)