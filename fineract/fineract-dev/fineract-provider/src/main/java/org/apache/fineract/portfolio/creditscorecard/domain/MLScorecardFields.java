/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.io.Serializable;
import java.math.BigDecimal;
import java.util.Objects;

@Embeddable
public class MLScorecardFields implements Serializable {

    // Legacy fields (German Credit Dataset)
    @Column(name = "age")
    private Integer age;

    @Column(name = "sex")
    private String sex;

    @Column(name = "job")
    private String job;

    @Column(name = "housing")
    private String housing;

    @Column(name = "credit_amount", scale = 6, precision = 19)
    private BigDecimal creditAmount;

    @Column(name = "duration")
    private Integer duration;

    @Column(name = "purpose")
    private String purpose;

    // Vietnam Credit Scoring Model fields
    // Required fields (4 fields)
    @Column(name = "loan_amnt", scale = 6, precision = 19)
    private BigDecimal loanAmnt;

    @Column(name = "annual_inc", scale = 6, precision = 19)
    private BigDecimal annualInc;

    @Column(name = "dti", scale = 6, precision = 19)
    private BigDecimal dti;

    // Recommended fields (5 fields)
    @Column(name = "term", length = 20)
    private String term;

    @Column(name = "emp_length", length = 20)
    private String empLength;

    @Column(name = "home_ownership", length = 20)
    private String homeOwnership;

    @Column(name = "delinq_2yrs")
    private Integer delinq2yrs;

    @Column(name = "verification_status", length = 30)
    private String verificationStatus;

    // Optional fields (15 fields)
    @Column(name = "int_rate", scale = 6, precision = 19)
    private BigDecimal intRate;

    @Column(name = "installment", scale = 6, precision = 19)
    private BigDecimal installment;

    @Column(name = "open_acc")
    private Integer openAcc;

    @Column(name = "pub_rec")
    private Integer pubRec;

    @Column(name = "revol_util", scale = 6, precision = 19)
    private BigDecimal revolUtil;

    @Column(name = "total_acc")
    private Integer totalAcc;

    @Column(name = "inq_last_6mths")
    private Integer inqLast6mths;

    @Column(name = "revol_bal", scale = 6, precision = 19)
    private BigDecimal revolBal;

    @Column(name = "mort_acc")
    private Integer mortAcc;

    @Column(name = "acc_open_past_24mths")
    private Integer accOpenPast24mths;

    @Column(name = "pct_tl_nvr_dlq", scale = 6, precision = 19)
    private BigDecimal pctTlNvrDlq;

    @Column(name = "num_accts_ever_120_pd")
    private Integer numAcctsEver120pd;

    @Column(name = "tot_cur_bal", scale = 6, precision = 19)
    private BigDecimal totCurBal;

    @Column(name = "total_rev_hi_lim", scale = 6, precision = 19)
    private BigDecimal totalRevHiLim;

    @Column(name = "collections_12_mths_ex_med")
    private Integer collections12MthsExMed;

    // Bank Churn V3 fields
    @Column(name = "monthly_ir", scale = 6, precision = 19)
    private BigDecimal monthlyIr;

    @Column(name = "balance", scale = 6, precision = 19)
    private BigDecimal balance;

    // Digital Footprint V1 fields
    @Column(name = "battery_level")
    private Integer batteryLevel;

    @Column(name = "connection_type", length = 20)
    private String connectionType;

    @Column(name = "submission_hour")
    private Integer submissionHour;

    @Column(name = "location_match")
    private Boolean locationMatch;

    @Column(name = "device_score")
    private Integer deviceScore;

    public MLScorecardFields() {

    }

    public MLScorecardFields(Integer age, String sex, String job, String housing, BigDecimal creditAmount, Integer duration,
            String purpose) {
        this.age = age;
        this.sex = sex;
        this.job = job;
        this.housing = housing;
        this.creditAmount = creditAmount;
        this.duration = duration;
        this.purpose = purpose;
    }

    public Integer getAge() {
        return age;
    }

    public void setAge(Integer age) {
        this.age = age;
    }

    public String getSex() {
        return sex;
    }

    public void setSex(String sex) {
        this.sex = sex;
    }

    public String getJob() {
        return job;
    }

    public void setJob(String job) {
        this.job = job;
    }

    public String getHousing() {
        return housing;
    }

    public void setHousing(String housing) {
        this.housing = housing;
    }

    public BigDecimal getCreditAmount() {
        return creditAmount;
    }

    public void setCreditAmount(BigDecimal creditAmount) {
        this.creditAmount = creditAmount;
    }

    public Integer getDuration() {
        return duration;
    }

    public void setDuration(Integer duration) {
        this.duration = duration;
    }

    public String getPurpose() {
        return purpose;
    }

    public void setPurpose(String purpose) {
        this.purpose = purpose;
    }

    // Vietnam model getters and setters
    public BigDecimal getLoanAmnt() {
        return loanAmnt;
    }

    public void setLoanAmnt(BigDecimal loanAmnt) {
        this.loanAmnt = loanAmnt;
    }

    public BigDecimal getAnnualInc() {
        return annualInc;
    }

    public void setAnnualInc(BigDecimal annualInc) {
        this.annualInc = annualInc;
    }

    public BigDecimal getDti() {
        return dti;
    }

    public void setDti(BigDecimal dti) {
        this.dti = dti;
    }

    public String getTerm() {
        return term;
    }

    public void setTerm(String term) {
        this.term = term;
    }

    public String getEmpLength() {
        return empLength;
    }

    public void setEmpLength(String empLength) {
        this.empLength = empLength;
    }

    public String getHomeOwnership() {
        return homeOwnership;
    }

    public void setHomeOwnership(String homeOwnership) {
        this.homeOwnership = homeOwnership;
    }

    public Integer getDelinq2yrs() {
        return delinq2yrs;
    }

    public void setDelinq2yrs(Integer delinq2yrs) {
        this.delinq2yrs = delinq2yrs;
    }

    public String getVerificationStatus() {
        return verificationStatus;
    }

    public void setVerificationStatus(String verificationStatus) {
        this.verificationStatus = verificationStatus;
    }

    public BigDecimal getIntRate() {
        return intRate;
    }

    public void setIntRate(BigDecimal intRate) {
        this.intRate = intRate;
    }

    public BigDecimal getInstallment() {
        return installment;
    }

    public void setInstallment(BigDecimal installment) {
        this.installment = installment;
    }

    public Integer getOpenAcc() {
        return openAcc;
    }

    public void setOpenAcc(Integer openAcc) {
        this.openAcc = openAcc;
    }

    public Integer getPubRec() {
        return pubRec;
    }

    public void setPubRec(Integer pubRec) {
        this.pubRec = pubRec;
    }

    public BigDecimal getRevolUtil() {
        return revolUtil;
    }

    public void setRevolUtil(BigDecimal revolUtil) {
        this.revolUtil = revolUtil;
    }

    public Integer getTotalAcc() {
        return totalAcc;
    }

    public void setTotalAcc(Integer totalAcc) {
        this.totalAcc = totalAcc;
    }

    public Integer getInqLast6mths() {
        return inqLast6mths;
    }

    public void setInqLast6mths(Integer inqLast6mths) {
        this.inqLast6mths = inqLast6mths;
    }

    public BigDecimal getRevolBal() {
        return revolBal;
    }

    public void setRevolBal(BigDecimal revolBal) {
        this.revolBal = revolBal;
    }

    public Integer getMortAcc() {
        return mortAcc;
    }

    public void setMortAcc(Integer mortAcc) {
        this.mortAcc = mortAcc;
    }

    public Integer getAccOpenPast24mths() {
        return accOpenPast24mths;
    }

    public void setAccOpenPast24mths(Integer accOpenPast24mths) {
        this.accOpenPast24mths = accOpenPast24mths;
    }

    public BigDecimal getPctTlNvrDlq() {
        return pctTlNvrDlq;
    }

    public void setPctTlNvrDlq(BigDecimal pctTlNvrDlq) {
        this.pctTlNvrDlq = pctTlNvrDlq;
    }

    public Integer getNumAcctsEver120pd() {
        return numAcctsEver120pd;
    }

    public void setNumAcctsEver120pd(Integer numAcctsEver120pd) {
        this.numAcctsEver120pd = numAcctsEver120pd;
    }

    public BigDecimal getTotCurBal() {
        return totCurBal;
    }

    public void setTotCurBal(BigDecimal totCurBal) {
        this.totCurBal = totCurBal;
    }

    public BigDecimal getTotalRevHiLim() {
        return totalRevHiLim;
    }

    public void setTotalRevHiLim(BigDecimal totalRevHiLim) {
        this.totalRevHiLim = totalRevHiLim;
    }

    public Integer getCollections12MthsExMed() {
        return collections12MthsExMed;
    }

    public void setCollections12MthsExMed(Integer collections12MthsExMed) {
        this.collections12MthsExMed = collections12MthsExMed;
    }

    public BigDecimal getMonthlyIr() {
        return monthlyIr;
    }

    public void setMonthlyIr(BigDecimal monthlyIr) {
        this.monthlyIr = monthlyIr;
    }

    public BigDecimal getBalance() {
        return balance;
    }

    public void setBalance(BigDecimal balance) {
        this.balance = balance;
    }

    // Digital Footprint getters and setters
    public Integer getBatteryLevel() {
        return batteryLevel;
    }

    public void setBatteryLevel(Integer batteryLevel) {
        this.batteryLevel = batteryLevel;
    }

    public String getConnectionType() {
        return connectionType;
    }

    public void setConnectionType(String connectionType) {
        this.connectionType = connectionType;
    }

    public Integer getSubmissionHour() {
        return submissionHour;
    }

    public void setSubmissionHour(Integer submissionHour) {
        this.submissionHour = submissionHour;
    }

    public Boolean getLocationMatch() {
        return locationMatch;
    }

    public void setLocationMatch(Boolean locationMatch) {
        this.locationMatch = locationMatch;
    }

    public Integer getDeviceScore() {
        return deviceScore;
    }

    public void setDeviceScore(Integer deviceScore) {
        this.deviceScore = deviceScore;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof MLScorecardFields)) {
            return false;
        }
        MLScorecardFields that = (MLScorecardFields) o;
        return Objects.equals(age, that.age) && Objects.equals(sex, that.sex) && Objects.equals(job, that.job)
                && Objects.equals(housing, that.housing) && Objects.equals(creditAmount, that.creditAmount)
                && Objects.equals(duration, that.duration) && Objects.equals(purpose, that.purpose)
                && Objects.equals(loanAmnt, that.loanAmnt) && Objects.equals(annualInc, that.annualInc)
                && Objects.equals(dti, that.dti) && Objects.equals(term, that.term)
                && Objects.equals(empLength, that.empLength) && Objects.equals(homeOwnership, that.homeOwnership)
                && Objects.equals(delinq2yrs, that.delinq2yrs) && Objects.equals(verificationStatus, that.verificationStatus)
                && Objects.equals(intRate, that.intRate) && Objects.equals(installment, that.installment)
                && Objects.equals(openAcc, that.openAcc) && Objects.equals(pubRec, that.pubRec)
                && Objects.equals(revolUtil, that.revolUtil) && Objects.equals(totalAcc, that.totalAcc)
                && Objects.equals(inqLast6mths, that.inqLast6mths) && Objects.equals(revolBal, that.revolBal)
                && Objects.equals(mortAcc, that.mortAcc) && Objects.equals(accOpenPast24mths, that.accOpenPast24mths)
                && Objects.equals(pctTlNvrDlq, that.pctTlNvrDlq) && Objects.equals(numAcctsEver120pd, that.numAcctsEver120pd)
                && Objects.equals(totCurBal, that.totCurBal) && Objects.equals(totalRevHiLim, that.totalRevHiLim)
                && Objects.equals(collections12MthsExMed, that.collections12MthsExMed);
    }

    @Override
    public int hashCode() {
        return Objects.hash(age, sex, job, housing, creditAmount, duration, purpose,
                loanAmnt, annualInc, dti, term, empLength, homeOwnership, delinq2yrs, verificationStatus,
                intRate, installment, openAcc, pubRec, revolUtil, totalAcc, inqLast6mths, revolBal,
                mortAcc, accOpenPast24mths, pctTlNvrDlq, numAcctsEver120pd, totCurBal, totalRevHiLim,
                collections12MthsExMed);
    }

    @Override
    public String toString() {
        return "MLScorecardFields{" + "age=" + age + ", sex='" + sex + '\'' + ", job='" + job + '\'' + ", housing='" + housing + '\''
                + ", creditAmount=" + creditAmount + ", duration=" + duration + ", purpose='" + purpose + '\''
                + ", loanAmnt=" + loanAmnt + ", annualInc=" + annualInc + ", dti=" + dti
                + ", term='" + term + '\'' + ", empLength='" + empLength + '\'' + ", homeOwnership='" + homeOwnership + '\''
                + ", delinq2yrs=" + delinq2yrs + ", verificationStatus='" + verificationStatus + '\'' + '}';
    }
}
